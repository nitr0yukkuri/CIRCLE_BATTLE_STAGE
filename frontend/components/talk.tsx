"use client";


import { Avatar } from "./core";

export function IncomingMessage({ name, message, time }: { name: string; message: string; time: string }) {
  return <div className="incoming-message"><Avatar label={name.slice(0, 1)} size="small"/><div className="bubble-column"><span className="message-name">{name}</span><div className="chat-bubble incoming-bubble">{message}</div><time>{time}</time></div></div>;
}

export function OutgoingMessage({ message, time }: { message: string; time: string }) {
  return <div className="outgoing-message"><div className="bubble-column"><div className="chat-bubble outgoing-bubble">{message}</div><time>{time}</time></div></div>;
}
