"use client";

import { Icon,TagPicker } from "@/components/shared";
import { tagOptions } from "@/screens/constants";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function PostScreen({ state }: { state: Pick<ConnectedPageState, "title" | "setTitle" | "description" | "setDescription" | "draftTags" | "setDraftTags" | "selectedImages" | "setSelectedImages" | "savedDraftId" | "fileRef" | "createIdeaMutation" | "submitIdea" | "selectImages"> }) {
  const { title, setTitle, description, setDescription, draftTags, setDraftTags, selectedImages, setSelectedImages, savedDraftId, fileRef, createIdeaMutation, submitIdea, selectImages } = state;
  return (<form className="post-form" onSubmit={submitIdea}>
        <label className="field-label" htmlFor="idea-title">タイトル <b>*</b></label>
        <input id="idea-title" className="text-input" value={title} onChange={event => setTitle(event.target.value)} placeholder="アイデア名" maxLength={80} required/>
        <div className="label-row"><label className="field-label" htmlFor="idea-description">説明 <b>*</b></label><span>{description.length}/500</span></div>
        <textarea id="idea-description" className="text-input text-area" value={description} onChange={event => setDescription(event.target.value)} placeholder="アイデア概要、募集する役割等" maxLength={500} required/>
        <button className="upload-panel" type="button" disabled={createIdeaMutation.isPending} onClick={() => fileRef.current?.click()}>
          <span className="upload-icon"><Icon name="upload" size={19}/></span>
          <span><b>{selectedImages.length ? `${selectedImages.length}枚の画像を選択中` : "画像を追加"}</b><small>複数可・任意</small></span>
          <span className="upload-plus"><Icon name="plus" size={20}/></span>
        </button>
        <input ref={fileRef} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple
          onChange={event => { selectImages(event.target.files); event.target.value = ""; }}/>
        {selectedImages.length > 0 && <div className="selected-image-list">{selectedImages.map((file, index) => <div key={index}>
          <span>{file.name}</span><button type="button" disabled={createIdeaMutation.isPending} aria-label={`${file.name}を削除`}
            onClick={() => setSelectedImages(current => current.filter((_, itemIndex) => itemIndex !== index))}><Icon name="close" size={14}/></button>
        </div>)}</div>}
        {savedDraftId && createIdeaMutation.isError && <p className="auth-error" role="alert">下書きは保存されています。投稿を再試行できます。</p>}
        <label className="field-label tag-label">ジャンル・技術（任意）</label>
        <TagPicker tags={tagOptions} selected={draftTags} inForm className="tag-picker"
          onToggle={tag => setDraftTags(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag])}/>
        <button className="primary-button publish-button" disabled={createIdeaMutation.isPending} type="submit">
          {createIdeaMutation.isPending && createIdeaMutation.variables ? "投稿中…" : "アイデアを投稿する"}
        </button>
      </form>);
}
