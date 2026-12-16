"use client";

import { Icon,IdeaImageGallery,TagPicker } from "@/components/shared";
import type { Idea } from "@/lib/contracts";
import { tagOptions } from "@/screens/constants";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
import { FormEvent,useState } from "react";

export function PostScreen({ state, editingIdea, isSaving = false, onEditSave }: {
  state: Pick<ConnectedPageState, "title" | "setTitle" | "description" | "setDescription" | "draftTags" | "setDraftTags" | "selectedImages" | "setSelectedImages" | "savedDraftId" | "activeDraft" | "fileRef" | "createIdeaMutation" | "submitIdea" | "saveIdea" | "selectImages">;
  editingIdea?: Idea; isSaving?: boolean; onEditSave?: (values: { title: string; description: string; tags: string[] }) => void;
}) {
  const { title, setTitle, description, setDescription, draftTags, setDraftTags, selectedImages, setSelectedImages, savedDraftId, activeDraft, fileRef, createIdeaMutation, submitIdea, saveIdea, selectImages } = state;
  const [editTitle, setEditTitle] = useState(editingIdea?.title ?? "");
  const [editDescription, setEditDescription] = useState(editingIdea?.description ?? "");
  const [editTags, setEditTags] = useState(editingIdea?.tags ?? []);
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
    onEditSave?.({ title: editTitle.trim(), description: editDescription.trim(), tags: editTags });
  } : submitIdea;
  return (<form className="post-form" onSubmit={submit}>
        <label className="field-label" htmlFor="idea-title">タイトル <b>*</b></label>
        <input id="idea-title" className="text-input" value={formTitle} onChange={event => setFormTitle(event.target.value)} placeholder="アイデア名" maxLength={80} required/>
        <div className="label-row"><label className="field-label" htmlFor="idea-description">説明 <b>*</b></label><span>{formDescription.length}/500</span></div>
        <textarea id="idea-description" className="text-input text-area" value={formDescription} onChange={event => setFormDescription(event.target.value)} placeholder="アイデア概要、募集する役割等" maxLength={500} required/>
        {!editingIdea && <>
        <button className="upload-panel" type="button" disabled={createIdeaMutation.isPending} onClick={() => fileRef.current?.click()}>
          <span className="photo-icon"><Icon name="photo" size={24}/></span>
          <span><b>{selectedImages.length ? `${selectedImages.length}枚の画像を選択中` : savedImageCount ? `${savedImageCount}枚の保存済み画像` : "画像を追加"}</b><small>複数可・任意</small></span>
          <span className="upload-action-icon"><Icon name="upload" size={20}/></span>
        </button>
        {currentDraft && savedImageCount > 0 && <IdeaImageGallery idea={currentDraft}/>}
        <input ref={fileRef} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple
          onChange={event => { selectImages(event.target.files); event.target.value = ""; }}/>
        {selectedImages.length > 0 && <div className="selected-image-list">{selectedImages.map((file, index) => <div key={index}>
          <span>{file.name}</span><button type="button" disabled={createIdeaMutation.isPending} aria-label={`${file.name}を削除`}
            onClick={() => setSelectedImages(current => current.filter((_, itemIndex) => itemIndex !== index))}><Icon name="close" size={14}/></button>
        </div>)}</div>}
        {savedDraftId && createIdeaMutation.isError && <p className="auth-error" role="alert">下書きは保存されています。投稿を再試行できます。</p>}
        </>}
        <label className="field-label tag-label">ジャンル・技術（任意）</label>
        <TagPicker tags={tagOptions} selected={formTags} inForm className="tag-picker"
          onToggle={tag => setFormTags(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag])}/>
        <button className="primary-button publish-button" disabled={editingIdea ? isSaving : createIdeaMutation.isPending} type="submit">
          {editingIdea ? (isSaving ? "保存中…" : "変更を保存") : (createIdeaMutation.isPending && createIdeaMutation.variables ? "投稿中…" : "アイデアを投稿する")}
        </button>
        {!editingIdea && <button className="draft-save-button" type="button" disabled={createIdeaMutation.isPending} onClick={() => saveIdea(false)}>{createIdeaMutation.isPending && createIdeaMutation.variables === false ? "保存中…" : "下書きに保存"}</button>}
      </form>);
}
