from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from jinja2 import Environment, select_autoescape
from pydantic import BaseModel, ConfigDict, Field
from psycopg import Connection
from psycopg.types.json import Jsonb
from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import sync_playwright

from app.api.routes.teams import _require_team_member
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.database import get_authenticated_db_connection
from app.core.storage import create_signed_read_url, upload_private_file

router=APIRouter(tags=["specifications"])


class FeatureSpec(BaseModel):
    feature_id: str=Field(min_length=2,max_length=20,pattern=r"^[A-Z][A-Z0-9_-]+$")
    title: str=Field(min_length=1,max_length=160)
    common: str=Field(default="",max_length=5000)
    frontend: str=Field(default="",max_length=5000)
    backend: str=Field(default="",max_length=5000)
    api_contract: dict[str,object]=Field(default_factory=dict)


class SpecDiagram(BaseModel):
    title: str=Field(min_length=1,max_length=120)
    mermaid: str=Field(min_length=1,max_length=10000)


class SpecificationContent(BaseModel):
    model_config=ConfigDict(extra="forbid")

    background: str=Field(default="",max_length=5000)
    goal: str=Field(default="",max_length=5000)
    features: list[FeatureSpec]=Field(default_factory=list,max_length=50)
    non_functional: list[str]=Field(default_factory=list,max_length=30)
    open_questions: list[str]=Field(default_factory=list,max_length=50)
    diagrams: list[SpecDiagram]=Field(default_factory=list,max_length=20)


class SpecificationCreate(BaseModel):
    title: str=Field(min_length=1,max_length=160)
    content: SpecificationContent=Field(default_factory=SpecificationContent)


class SpecificationUpdate(BaseModel):
    title: str|None=Field(default=None,min_length=1,max_length=160)
    content: SpecificationContent|None=None


class SpecificationResponse(BaseModel):
    id: str
    team_id: str
    version: int
    status: Literal["draft","approved"]
    title: str
    content: SpecificationContent
    created_by: str
    created_at: datetime
    approved_at: datetime|None
    approvals: list[str]


class ExportRequest(BaseModel):
    document_types: list[Literal["common","frontend","backend"]]=Field(default_factory=lambda:["common","frontend","backend"],min_length=1,max_length=3)


class ExportLink(BaseModel):
    document_type: Literal["common","frontend","backend"]
    signed_url: str
    expires_in: int


class ExportResponse(BaseModel):
    specification_id: str
    version: int
    files: list[ExportLink]


def _load_spec(connection: Connection,specification_id: UUID,user_id: UUID) -> dict:
    spec=connection.execute("select id,team_id,version,status,title,content,created_by,created_at,approved_at from public.specifications where id=%s",(specification_id,)).fetchone()
    if spec is None:
        raise HTTPException(status_code=404,detail="Specification not found")
    _require_team_member(connection,spec["team_id"],user_id,active=False)
    approvals=connection.execute("select p.public_id::text from public.specification_approvals a join public.profiles p on p.user_id=a.user_id where a.specification_id=%s order by a.approved_at",(specification_id,)).fetchall()
    creator=connection.execute("select public_id::text from public.profiles where user_id=%s",(spec["created_by"],)).fetchone()
    return {"id":str(spec["id"]),"team_id":str(spec["team_id"]),"version":spec["version"],"status":spec["status"],"title":spec["title"],"content":SpecificationContent.model_validate(spec["content"]),"created_by":creator["public_id"],"created_at":spec["created_at"],"approved_at":spec["approved_at"],"approvals":[row["public_id"] for row in approvals]}


@router.get("/teams/{team_id}/specifications",response_model=list[SpecificationResponse])
def list_specifications(
    team_id: UUID,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection),
) -> list[dict]:
    _require_team_member(connection,team_id,user.id,active=False)
    ids=connection.execute("select id from public.specifications where team_id=%s order by version desc",(team_id,)).fetchall()
    return [_load_spec(connection,row["id"],user.id) for row in ids]


@router.post("/teams/{team_id}/specifications",response_model=SpecificationResponse,status_code=status.HTTP_201_CREATED)
def create_specification(
    team_id: UUID,
    body: SpecificationCreate,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection),
) -> dict:
    _require_team_member(connection,team_id,user.id)
    connection.execute("select id from public.teams where id=%s for update",(team_id,))
    active_draft=connection.execute("select id from public.specifications where team_id=%s and status='draft' limit 1",(team_id,)).fetchone()
    if active_draft:
        raise HTTPException(status_code=409,detail="Edit the current draft before creating another version")
    version=connection.execute("select coalesce(max(version),0)+1 as version from public.specifications where team_id=%s",(team_id,)).fetchone()["version"]
    row=connection.execute("insert into public.specifications(team_id,version,title,content,created_by) values (%s,%s,%s,%s,%s) returning id",(team_id,version,body.title.strip(),Jsonb(body.content.model_dump(mode="json")),user.id)).fetchone()
    return _load_spec(connection,row["id"],user.id)


@router.get("/specifications/{specification_id}",response_model=SpecificationResponse)
def get_specification(
    specification_id: UUID,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection),
) -> dict:
    return _load_spec(connection,specification_id,user.id)


@router.patch("/specifications/{specification_id}",response_model=SpecificationResponse)
def update_specification(
    specification_id: UUID,
    body: SpecificationUpdate,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection),
) -> dict:
    spec=connection.execute("select team_id,status from public.specifications where id=%s for update",(specification_id,)).fetchone()
    if spec is None:
        raise HTTPException(status_code=404,detail="Specification not found")
    _require_team_member(connection,spec["team_id"],user.id)
    if spec["status"]!="draft":
        raise HTTPException(status_code=409,detail="Approved specifications are immutable")
    changes=body.model_dump(exclude_unset=True)
    if ("title" in changes and changes["title"] is None) or ("content" in changes and changes["content"] is None):
        raise HTTPException(status_code=422,detail="Title and content cannot be null")
    setters=[]; values=[]
    if "title" in changes:
        setters.append("title=%s"); values.append(changes["title"].strip() if changes["title"] else changes["title"])
    if "content" in changes:
        setters.append("content=%s"); values.append(Jsonb(changes["content"].model_dump(mode="json")))
    if setters:
        values.append(specification_id)
        connection.execute(f"update public.specifications set {', '.join(setters) if setters else ''} where id=%s",tuple(values))
        connection.execute("delete from public.specification_approvals where specification_id=%s",(specification_id,))
    return _load_spec(connection,specification_id,user.id)


@router.post("/specifications/{specification_id}/approve",response_model=SpecificationResponse)
def approve_specification(
    specification_id: UUID,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection),
) -> dict:
    spec=connection.execute("select team_id,status from public.specifications where id=%s for update",(specification_id,)).fetchone()
    if spec is None:
        raise HTTPException(status_code=404,detail="Specification not found")
    _require_team_member(connection,spec["team_id"],user.id)
    if spec["status"]!="draft":
        return _load_spec(connection,specification_id,user.id)
    connection.execute("insert into public.specification_approvals(specification_id,user_id) values (%s,%s) on conflict do nothing",(specification_id,user.id))
    counts=connection.execute("select (select count(*)::int from public.team_members where team_id=%s and left_at is null) as members,(select count(*)::int from public.specification_approvals a join public.team_members m on m.user_id=a.user_id and m.team_id=%s and m.left_at is null where a.specification_id=%s) as approvals",(spec["team_id"],spec["team_id"],specification_id)).fetchone()
    if counts["members"]>0 and counts["members"]==counts["approvals"]:
        connection.execute("update public.specifications set status='approved',approved_at=now() where id=%s and status='draft'",(specification_id,))
    return _load_spec(connection,specification_id,user.id)


def _document_sections(spec: dict,document_type: str) -> dict:
    content=spec["content"].model_dump()
    sections=[]
    sections.append({"title":"背景","body":content["background"]})
    sections.append({"title":"目的","body":content["goal"]})
    features=[]
    for feature in content["features"]:
        block={"feature_id":feature["feature_id"],"title":feature["title"]}
        if feature.get("common"):
            block["共通仕様"]=feature["common"]
        if document_type in ("common","frontend") and feature.get("frontend"):
            block["フロント仕様"]=feature["frontend"]
        if document_type in ("common","backend") and feature.get("backend"):
            block["バックエンド仕様"]=feature["backend"]
        if document_type in ("common","backend") and feature.get("api_contract"):
            block["API契約"]=feature["api_contract"]
        features.append(block)
    return {"sections":sections,"features":features,"non_functional":content["non_functional"],"open_questions":content["open_questions"],"diagrams":content["diagrams"]}


def _render_html(spec: dict,document_type: str) -> str:
    data=_document_sections(spec,document_type)
    template="""
    <!doctype html><html lang="ja"><head><meta charset="utf-8"><style>
    @page{size:A4;margin:18mm 15mm}body{font-family:'Noto Sans CJK JP','Noto Sans JP',sans-serif;color:#202124;font-size:10pt;line-height:1.65}
    h1{font-size:22pt;border-bottom:2px solid #222;padding-bottom:8px}h2{font-size:15pt;margin-top:22px;border-bottom:1px solid #ddd}
    h3{font-size:12pt;margin-bottom:4px}section{break-inside:avoid;margin:10px 0 18px}.meta{color:#5f6368;font-size:9pt}
    pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f5f7;padding:10px;border-radius:6px;font-family:monospace;font-size:8pt}
    .feature-id{color:#666;font-size:8pt}.question{border-left:3px solid #888;padding-left:8px;margin:6px 0}
    </style></head><body>
    <h1>{{ spec.title }}</h1><p class="meta">{{ document_type }}仕様書｜版 {{ spec.version }}｜{{ spec.id }}</p>
    {% for section in data.sections %}<section><h2>{{ section.title }}</h2><p>{{ section.body or '未記入' }}</p></section>{% endfor %}
    <h2>機能仕様</h2>{% for feature in data.features %}<section><div class="feature-id">{{ feature.feature_id }}</div><h3>{{ feature.title }}</h3>
      {% for title,body in feature.items() %}{% if title not in ['feature_id','title'] %}<h4>{{ title }}</h4><pre>{{ body if body is string else body|tojson(indent=2) }}</pre>{% endif %}{% endfor %}
    </section>{% endfor %}
    <h2>非機能要件</h2><ul>{% for item in data.non_functional %}<li>{{ item }}</li>{% endfor %}</ul>
    <h2>未決事項</h2>{% for item in data.open_questions %}<div class="question">{{ item }}</div>{% else %}<p>なし</p>{% endfor %}
    {% if data.diagrams %}<h2>図表（Mermaid）</h2>{% for diagram in data.diagrams %}<h3>{{ diagram.title }}</h3><pre>{{ diagram.mermaid }}</pre>{% endfor %}{% endif %}
    </body></html>
    """
    environment=Environment(autoescape=select_autoescape(["html","xml"]))
    return environment.from_string(template).render(spec=spec,data=data,document_type=document_type.upper())


def _render_pdf(spec: dict,document_type: str) -> bytes:
    try:
        with sync_playwright() as playwright:
            browser=playwright.chromium.launch()
            try:
                page=browser.new_page()
                page.set_content(_render_html(spec,document_type),wait_until="load")
                return page.pdf(format="A4",print_background=True,prefer_css_page_size=True)
            finally:
                browser.close()
    except PlaywrightError as exc:
        raise HTTPException(status_code=503,detail="PDF rendering is unavailable; install the Playwright Chromium browser") from exc


@router.post("/specifications/{specification_id}/export",response_model=ExportResponse)
def export_specification(
    specification_id: UUID,
    body: ExportRequest,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection),
) -> dict:
    spec=_load_spec(connection,specification_id,user.id)
    if spec["status"]!="approved":
        raise HTTPException(status_code=409,detail="Approve the specification before exporting PDFs")
    files=[]
    for document_type in dict.fromkeys(body.document_types):
        path=f"{spec['team_id']}/{spec['id']}/v{spec['version']}/{document_type}.pdf"
        pdf=_render_pdf(spec,document_type)
        upload_private_file("team-specifications",path,pdf,"application/pdf")
        connection.execute(
            "insert into public.spec_exports(specification_id,document_type,storage_path) values (%s,%s,%s) on conflict(specification_id,document_type) do update set storage_path=excluded.storage_path",
            (specification_id,document_type,path),
        )
        files.append({"document_type":document_type,"signed_url":create_signed_read_url("team-specifications",path,3600),"expires_in":3600})
    return {"specification_id":str(specification_id),"version":spec["version"],"files":files}


@router.get("/specifications/{specification_id}/exports",response_model=ExportResponse)
def list_specification_exports(
    specification_id: UUID,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection),
) -> dict:
    spec=_load_spec(connection,specification_id,user.id)
    exports=connection.execute("select document_type,storage_path from public.spec_exports where specification_id=%s order by document_type",(specification_id,)).fetchall()
    files=[{"document_type":row["document_type"],"signed_url":create_signed_read_url("team-specifications",row["storage_path"],3600),"expires_in":3600} for row in exports]
    return {"specification_id":str(specification_id),"version":spec["version"],"files":files}
