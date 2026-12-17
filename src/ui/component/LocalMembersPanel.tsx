import { useEffect, useRef, useState } from "react";
import { Check, Plus, Trash2, Users, X } from "lucide-react";
import type { AuthUser, DeliveryContact } from "../../types";
import { requestDesktop } from "../../desktop";

const membersPath = "/api/groups/local-workspace/members";

export function LocalMembersPanel({ members, onRefresh, onClose }: {
  members: AuthUser[]; onRefresh: () => Promise<void>; onClose: () => void;
}) {
  const [addresses, setAddresses] = useState(false);
  const [recipient, setRecipient] = useState<AuthUser | null>(null);
  const [contact, setContact] = useState<DeliveryContact>({email:"", lineName:"", officialId:""});
  const [name, setName] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState<AuthUser | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmationInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (deleting) confirmationInputRef.current?.focus();
  }, [deleting]);

  async function save(method: string, id?: string, memberName?: string, destination?: DeliveryContact) {
    setBusy(true);
    setError("");
    try {
      await requestDesktop(method, id ? `${membersPath}/${id}` : membersPath, destination ? { contact: destination } : memberName === undefined ? undefined : { name: memberName });
      await onRefresh();
      if (destination) setRecipient(null);
      else if (id) setDrafts((current) => { const next = { ...current }; delete next[id]; return next; });
      else setName("");
      setDeleting(null);
      setConfirmation("");
    } catch (error) { setError(error instanceof Error ? error.message : "メンバーを保存できませんでした"); }
    finally { setBusy(false); }
  }

  return <>
    <button className="account-panel-overlay" aria-label="メンバー管理を閉じる" onClick={onClose} />
    <aside className="account-panel local-members-panel" aria-label="メンバー管理">
      <div className="account-panel-header">
        <Users size={24} />
        <h2>アカウント</h2>
        <button className="icon-button" title="閉じる" aria-label="メンバー管理を閉じる" onClick={onClose}><X size={18} /></button>
      </div>
      <div className="change-tabs" role="tablist" aria-label="アカウントの設定">
        {["メンバー管理", "送信先"].map((label,index) => <button key={label} role="tab" disabled={busy}
          aria-selected={addresses === Boolean(index)}
          onClick={() => {setAddresses(Boolean(index)); setRecipient(null); setDeleting(null); setError("");}}>{label}</button>)}
      </div>
      {!addresses && <form className="local-member-add" onSubmit={(event) => { event.preventDefault(); void save("POST", undefined, name); }}>
        <input aria-label="新しいメンバー名" placeholder="メンバー名" value={name} maxLength={100} disabled={busy} onChange={(event) => setName(event.target.value)} />
        <button className="icon-button" title="メンバーを追加" aria-label="メンバーを追加" disabled={busy || !name.trim()}><Plus size={18} /></button>
      </form>}
      {error && <p className="account-panel-message" role="alert">{error}</p>}
      {recipient && <form className="contact-edit" onSubmit={event => { event.preventDefault(); void save("PATCH", recipient.id, undefined, contact); }}>
        <strong>{recipient.name}の送信先</strong>
        <label>メールアドレス<input type="email" maxLength={254} value={contact.email} onChange={e => setContact({...contact,email:e.target.value})} placeholder="name@example.com" /></label>
        <small>空欄で保存するとメールの登録を解除します。</small>
        <div className="local-member-delete-actions">
          <button className="secondary-button" type="button" disabled={busy} onClick={() => {setRecipient(null);setError("");}}>キャンセル</button>
          <button className="primary-button" disabled={busy}>送信先を保存</button>
        </div>
      </form>}
      {deleting && <form className="local-member-delete" onSubmit={(event) => { event.preventDefault(); if (!busy && (confirmation === deleting.name || confirmation === "DELETE")) void save("DELETE", deleting.id); }}>
        <p>{deleting.name}を登録一覧から削除します。過去のシフトは残ります。</p>
        <label>確認のため「{deleting.name}」と入力してください<input ref={confirmationInputRef} aria-label="削除確認" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} disabled={busy} autoComplete="off" /></label>
        <div className="local-member-delete-actions">
          <button className="secondary-button" type="button" onClick={() => { setDeleting(null); setConfirmation(""); }} disabled={busy}>キャンセル</button>
          <button className="danger-button" disabled={busy || (confirmation !== deleting.name && confirmation !== "DELETE")}>削除</button>
        </div>
      </form>}
      {addresses && !recipient && <div className="account-member-list">
        <strong>Gmailの送信先</strong>
        <small>メンバーを選んでメールアドレスを登録します。登録した人が一斉送信の宛先になります。</small>
        {members.map(member => <button className="contact-button" key={member.id} aria-label={member.name+"の送信先"}
          onClick={() => {
            setRecipient(member);
            setContact(member.contact ?? {email:"",lineName:"",officialId:""});
            setError("");
          }}>
          {member.name}<span>{member.contact?.email || "未登録"}</span>
        </button>)}
        {!members.length && <p>「メンバー管理」でメンバーを追加してください。</p>}
      </div>}
      {!addresses && <div className="account-member-list">
        {members.map((member) => <form className="local-member-row" key={member.id} onSubmit={(event) => { event.preventDefault(); void save("PATCH", member.id, drafts[member.id] ?? member.name); }}>
          <input aria-label={`${member.name}の名前`} value={drafts[member.id] ?? member.name} maxLength={100} disabled={busy} onChange={(event) => setDrafts((current) => ({ ...current, [member.id]: event.target.value }))} />
          <button className="icon-button" title="名前を保存" aria-label={`${member.name}の名前を保存`} disabled={busy || !drafts[member.id]?.trim() || drafts[member.id] === member.name}><Check size={16} /></button>
          <button type="button" className="icon-button" title="メンバーを削除" aria-label={`${member.name}を削除`} disabled={busy} onClick={() => { setDeleting(member); setConfirmation(""); }}><Trash2 size={16} /></button>
        </form>)}
        {!members.length && <div className="empty-state compact">メンバーはいません</div>}
      </div>}
    </aside>
  </>;
}
