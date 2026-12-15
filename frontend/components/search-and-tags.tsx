"use client";

import { Icon } from "./core";

export function SearchBox({ value, onChange, placeholder, className, clearable = false }: {
  value: string; onChange: (value: string) => void; placeholder: string; className?: string; clearable?: boolean;
}) {
  return <div className={className ? `search-box ${className}` : "search-box"}>
    <Icon name="search" size={19}/><input value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder}/>
    {clearable && value && <button className="clear-button" onClick={() => onChange("")} aria-label="検索をクリア"><Icon name="close" size={16}/></button>}
  </div>;
}

export function TagPicker({ tags, selected, onToggle, className, inForm = false }: {
  tags: string[]; selected: string[]; onToggle: (tag: string) => void; className?: string; inForm?: boolean;
}) {
  return <div className={className ? `chips-row ${className}` : "chips-row"}>{tags.map(tag =>
    <button type={inForm ? "button" : undefined} key={tag} className={`filter-chip ${selected.includes(tag) ? "chip-selected" : ""}`}
      aria-pressed={inForm ? undefined : selected.includes(tag)} onClick={() => onToggle(tag)}>{tag}</button>
  )}</div>;
}
