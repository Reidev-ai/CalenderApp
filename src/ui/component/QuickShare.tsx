import { useRef, useState } from "react";
import type { AuthUser } from "../../types";

export function QuickShare({ members, individualImages, scope, period, disabled, prepare }: {
  members: AuthUser[]; individualImages: boolean; scope: string; period: string; disabled: boolean;
  prepare: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const registered = members.filter(m => m.contact?.email);
  const addresses = [...new Set(registered.map(m => m.contact!.email))];
  const draft = "https://mail.google.com/mail/?" + new URLSearchParams({
    view: "cm", fs: "1", bcc: addresses.join(","), su: period + "の予定表",
    body: "予定表をお送りします。ご確認をお願いします。",
  });

  async function compose() {
    setBusy(true);
    try {
      await prepare();
      window.open(draft, "_blank", "noopener,noreferrer");
      setMessage("開いたフォルダーからファイルを添付し、宛先を確認して送信してください。送信が終わるまでカレンダーを閉じないでください。");
    } catch {
      setMessage("ファイルを準備できませんでした。保存してから添付してください。");
    } finally { setBusy(false); }
  }

  return <>
    <button className="secondary-button" disabled={disabled} onClick={() => {setMessage(""); dialog.current?.showModal();}}>一斉送信</button>
    <dialog className="bulk-dialog" aria-label="一斉送信の確認" ref={dialog}>
      <h2>一斉送信</h2>
      {individualImages ? <p>メンバー別の画像は一斉送信できません。全員に同じ画像を送るには、保存する範囲を「現在の表示」にしてください。</p>
      : !addresses.length ? <p>送信先がありません。「アカウント」→「送信先」でメールアドレスを登録してください。</p>
      : <>
        <p>送る内容　<strong>{scope}</strong></p>
        <strong>宛先 {addresses.length}件</strong>
        <ul>{registered.map(m => <li key={m.id}>{m.name}　{m.contact?.email}</li>)}</ul>
        {members.length > registered.length && <p>未登録の{members.length - registered.length}人は宛先に含みません。</p>}
        <p>全員に同じファイルを送ります。お互いのアドレスが見えないように、宛先はBCCに入れます。添付と送信はGmailで行ってください。</p>
      </>}
      <div role="status">{message}</div>
      <footer>
        <button className="secondary-button" disabled={busy} onClick={() => dialog.current?.close()}>閉じる</button>
        {!individualImages && !!addresses.length && <button className="primary-button" disabled={disabled || busy} onClick={compose}>{busy ? "準備中…" : "Gmailで作成"}</button>}
      </footer>
    </dialog>
  </>;
}
