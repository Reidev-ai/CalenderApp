import { useEffect, useRef, useState } from "react";
import { CalendarPlus, Clock, CircleHelp, FileDown, ZoomIn, ChartNoAxesColumn, Send } from "lucide-react";

import { isDesktopApp } from "../../desktop";

const pages = [
  { icon: ZoomIn, title: "見やすい大きさに調整", example: "設定  →  表示倍率", text: "「＋」で大きく、「−」で小さくできます。中央の数字を押すと100%に戻ります。次回も同じ大きさで開きます。" },
  ...(isDesktopApp ? [
    { icon: ChartNoAxesColumn, title: "変更前と今の予定を比べる", example: "変更点  →  グラフ", text: "変更する前に「今の予定を記録」を押します。予定を変更して保存したら「変更点」を開き、「グラフ」で以前の記録を選ぶと、今との違いが分かります。" },
    { icon: Send, title: "予定表を送る準備", example: "アカウント  →  送信先", text: "宛先を登録したら「画像・Excelで保存」の「一斉送信」を開きます。予定表の内容を確認し、Gmailでファイルを添付して送信してください。" },
  ] : []),
  { icon: Clock, title: "日をまたぐ予定を入力", example: "23:00  →  翌日 00:00", text: "終了予定時間の「時」を選び、23時のときに ↑ キーを押すと、終了日も翌日に進みます。↓ キーで前日の23時に戻せます。" },
  { icon: CalendarPlus, title: "予定を追加する", example: "予定を追加  →  入力  →  保存", text: "予定を入れる日を選び、「予定を追加」を押します。現場名や時間、担当するメンバーを入力したら保存しましょう。" },
  { icon: CircleHelp, title: "表示する内容を選ぶ", example: "設定  →  予定に表示する項目", text: "項目を押したまま上下に動かすと、上の項目から優先して表示されます。説明を読むには「？」にカーソルを合わせるか、タップしてください。" },
  { icon: FileDown, title: "カレンダーを保存する", example: "設定  →  画像・Excelで保存", text: "画像やExcelファイルにして、予定を共有できます。保存する前に、表示される内容を確認しましょう。" },
];

export function WelcomeGuide({ version, updated, onClose }: { version: string; updated: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const { icon: Icon, title, example, text } = pages[index];
  const last = index === pages.length - 1;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog className="welcome-guide" ref={dialog} aria-labelledby="guide-heading" onCancel={onClose}>
      <header>
        <strong>{updated ? "更新後のご案内" : "新機能と使い方"}　v{version}</strong>
        <button type="button" onClick={onClose}>スキップ</button>
      </header>
      <section aria-live="polite" aria-atomic="true">
        <div className="guide-example"><Icon size={36} aria-hidden="true" />{example}</div>
        <h2 id="guide-heading">{title}</h2>
        <p>{text}</p>
      </section>
      <small>設定の「新機能と使い方を見る」から、いつでも見直せます。</small>
      <footer>
        <span>{index + 1} / {pages.length}</span>
        {index > 0 && <button className="secondary-button" onClick={() => setIndex(index - 1)}>戻る</button>}
        <button className="primary-button" onClick={last ? onClose : () => setIndex(index + 1)}>{last ? "閉じる" : "次へ"}</button>
      </footer>
    </dialog>
  );
}
