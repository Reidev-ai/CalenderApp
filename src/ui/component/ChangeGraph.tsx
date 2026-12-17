import type { ScheduleBaseline } from "../../comparisonTypes";

export function ChangeGraph({ records, activeId, loading, onSelect, count }: {
  records: ScheduleBaseline[];
  activeId: string;
  loading: boolean;
  onSelect: (id: string) => Promise<boolean>;
  count: number;
}) {
  return <section className="change-graph" aria-label="記録の履歴">
    <div className="history-row current">
      <strong>今の予定</strong>
      <span>選んだ記録から {count}件の変更</span>
      <b>現在</b>
    </div>
    {records.map((record, index) => <button key={record.id} className="history-row" disabled={loading}
      aria-pressed={record.id === activeId} onClick={() => void onSelect(record.id)}>
      <strong>{record.name || "名前なしの記録"}</strong>
      <time dateTime={record.savedAt}>{new Date(record.savedAt).toLocaleString("ja-JP")}</time>
      {record.id === activeId ? <b>比較中</b> : index === 0 && <b>最新の記録</b>}
    </button>)}
    <p>記録を選ぶと、今の予定との違いを下に表示します。予定自体は変わりません。</p>
  </section>;
}
