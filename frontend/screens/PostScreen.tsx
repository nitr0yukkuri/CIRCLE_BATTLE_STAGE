"use client";

import { Icon,IdeaImageGallery,TagPicker } from "@/components/shared";
import { ideasApi, type IdeaImageAsset } from "@/lib/api/ideas";
import type { Idea } from "@/lib/contracts";
import { tagOptions } from "@/screens/constants";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
import { useQuery } from "@tanstack/react-query";
import { FormEvent,useRef,useState } from "react";

type EditValues = {
  title: string;
  description: string;
  tags: string[];
  newImages: File[];
  imagePathsToKeep?: string[];
  imagePathsToRemove: string[];
  original: { title: string; description: string; tags: string[]; imagePaths: string[] };
};

export function PostScreen({ state, editingIdea, isSaving = false, onEditSave }: {
  state: Pick<ConnectedPageState, "title" | "setTitle" | "description" | "setDescription" | "draftTags" | "setDraftTags" | "selectedImages" | "setSelectedImages" | "savedDraftId" | "activeDraft" | "fileRef" | "createIdeaMutation" | "submitIdea" | "saveIdea" | "selectImages" | "notify">;
  editingIdea?: Idea; isSaving?: boolean; onEditSave?: (values: EditValues) => void;
}) {
  const { title, setTitle, description, setDescription, draftTags, setDraftTags, selectedImages, setSelectedImages, savedDraftId, activeDraft, fileRef, createIdeaMutation, submitIdea, saveIdea, selectImages, notify } = state;
  const [editTitle, setEditTitle] = useState(editingIdea?.title ?? "");
  const [editDescription, setEditDescription] = useState(editingIdea?.description ?? "");
  const [editTags, setEditTags] = useState(editingIdea?.tags ?? []);
  const [editImages, setEditImages] = useState<File[]>([]);
  const [removedImagePaths, setRemovedImagePaths] = useState<string[]>([]);
  const editFileRef = useRef<HTMLInputElement>(null);
  const editImagesQuery = useQuery({
    queryKey: ["ideas", editingIdea?.id, "edit-image-assets", editingIdea?.image_positions],
    queryFn: async () => Promise.all((editingIdea?.image_positions ?? []).map(position => ideasApi.ideaImageAsset(editingIdea!.id, position))),
    enabled: Boolean(editingIdea?.image_positions.length),
    staleTime: 50 * 60 * 1000,
  });
  const existingEditImages: IdeaImageAsset[] = editingIdea ? (editImagesQuery.data ?? []) : [];
  const remainingEditImages = existingEditImages.filter(image => !removedImagePaths.includes(image.storage_path));
  const imageManagementReady = !editingIdea || editingIdea.image_positions.length === 0 || editImagesQuery.isSuccess;
  const imageChanged = editImages.length > 0 || removedImagePaths.length > 0;
  function selectEditImages(files: FileList | null) {
    if (!files) return;
    const next = Array.from(files);
    const savedCount = (editingIdea?.image_positions.length ?? 0) - removedImagePaths.length;
    if (savedCount + editImages.length + next.length > 5) { notify("画像は最大5枚までです"); return; }
    if (next.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type))) { notify("JPEG、PNG、WebP画像を選んでください"); return; }
    if (next.some(file => file.size > 10 * 1024 * 1024)) { notify("画像は1枚10MB以下にしてください"); return; }
    setEditImages(current => [...current, ...next]);
  }
  const formTitle = editingIdea ? editTitle : title;
  const formDescription = editingIdea ? editDescription : description;
  const formTags = editingIdea ? editTags : draftTags;
  const setFormTitle = editingIdea ? setEditTitle : setTitle;
  const setFormDescription = editingIdea ? setEditDescription : setDescription;
  const setFormTags = editingIdea ? setEditTags : setDraftTags;
  const currentDraft = activeDraft?.id === savedDraftId ? activeDraft : null;
  const savedImageCount = currentDraft?.image_positions.length ?? 0;
  const submit = editingIdea ? (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const allExistingPaths = existingEditImages.map(image => image.storage_path);
    onEditSave?.({
      title: editTitle.trim(), description: editDescription.trim(), tags: editTags, newImages: editImages,
      imagePathsToKeep: imageChanged ? remainingEditImages.map(image => image.storage_path) : undefined,
      imagePathsToRemove: existingEditImages.filter(image => removedImagePaths.includes(image.storage_path)).map(image => image.storage_path),
      original: { title: editingIdea.title, description: editingIdea.description, tags: editingIdea.tags, imagePaths: allExistingPaths },
    });
  } : submitIdea;
  return (<form className="post-form" onSubmit={submit}>
        <label className="field-label" htmlFor="idea-title">タイトル <b>*</b></label>
        <input id="idea-title" className="text-input" value={formTitle} onChange={event => setFormTitle(event.target.value)} placeholder="アイデア名" maxLength={80} required/>
        <div className="label-row"><label className="field-label" htmlFor="idea-description">説明 <b>*</b></label><span>{formDescription.length}/500</span></div>
        <textarea id="idea-description" className="text-input text-area" value={formDescription} onChange={event => setFormDescription(event.target.value)} placeholder="アイデア概要、募集する役割等" maxLength={500} required/>
        <button className="upload-panel" type="button" disabled={editingIdea ? isSaving || !imageManagementReady : createIdeaMutation.isPending} onClick={() => (editingIdea ? editFileRef : fileRef).current?.click()}>
          <span className="photo-icon"><Icon name="photo" size={24}/></span>
          <span><b>{editingIdea ? (editImages.length ? `${editImages.length}枚の画像を選択中` : "画像を追加") : selectedImages.length ? `${selectedImages.length}枚の画像を選択中` : savedImageCount ? `${savedImageCount}枚の保存済み画像` : "画像を追加"}</b><small>複数可・任意</small></span>
          <span className="upload-action-icon"><Icon name="upload" size={20}/></span>
        </button>
        {editingIdea && editingIdea.image_positions.length > 0 && editImagesQuery.isPending && <p className="edit-images-message">登録済み画像を読み込んでいます…</p>}
        {editingIdea && editImagesQuery.isError && <p className="auth-error" role="alert">登録済み画像を読み込めませんでした。時間をおいて再度開いてください。</p>}
        {editingIdea && remainingEditImages.length > 0 && <div className="idea-image-gallery editable-image-gallery">{remainingEditImages.map(image => <div className="editable-image-item" key={image.storage_path}>
          <img src={image.signed_url} alt={`${editingIdea.title} の画像 ${image.position + 1}`} loading="lazy"/>
          <button type="button" disabled={isSaving} aria-label={`${image.position + 1}枚目の画像を削除`} onClick={() => setRemovedImagePaths(paths => [...paths, image.storage_path])}><Icon name="close" size={15}/></button>
        </div>)}</div>}
        {!editingIdea && currentDraft && savedImageCount > 0 && <IdeaImageGallery idea={currentDraft}/>}
        <input ref={editingIdea ? editFileRef : fileRef} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple
          onChange={event => { if (editingIdea) selectEditImages(event.target.files); else selectImages(event.target.files); event.target.value = ""; }}/>
        {editingIdea && editImages.length > 0 && <div className="selected-image-list">{editImages.map((file, index) => <div key={`${file.name}-${index}`}>
          <span>{file.name}</span><button type="button" disabled={isSaving} aria-label={`${file.name}を削除`} onClick={() => setEditImages(current => current.filter((_, itemIndex) => itemIndex !== index))}><Icon name="close" size={14}/></button>
        </div>)}</div>}
        {!editingIdea && selectedImages.length > 0 && <div className="selected-image-list">{selectedImages.map((file, index) => <div key={index}>
          <span>{file.name}</span><button type="button" disabled={createIdeaMutation.isPending} aria-label={`${file.name}を削除`}
            onClick={() => setSelectedImages(current => current.filter((_, itemIndex) => itemIndex !== index))}><Icon name="close" size={14}/></button>
        </div>)}</div>}
        {!editingIdea && savedDraftId && createIdeaMutation.isError && <p className="auth-error" role="alert">下書きは保存されています。投稿を再試行できます。</p>}
        <label className="field-label tag-label">ジャンル・技術（任意）</label>
        <TagPicker tags={tagOptions} selected={formTags} inForm className="tag-picker"
          onToggle={tag => setFormTags(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag])}/>
        <button className="primary-button publish-button" disabled={editingIdea ? isSaving || (imageChanged && !imageManagementReady) : createIdeaMutation.isPending} type="submit">
          {editingIdea ? (isSaving ? "保存中…" : "変更を保存") : (createIdeaMutation.isPending && createIdeaMutation.variables ? "投稿中…" : "アイデアを投稿する")}
        </button>
        {!editingIdea && <button className="draft-save-button" type="button" disabled={createIdeaMutation.isPending} onClick={() => saveIdea(false)}>{createIdeaMutation.isPending && createIdeaMutation.variables === false ? "保存中…" : "下書きに保存"}</button>}
      </form>);
}
