// Translate known server messages here so older servers can keep their API responses.
const messages = new Map<string, string>([
  ["認証が必要です", "ログインしてください。"],
  ["セッションが無効です", "もう一度ログインしてください。"],
  ["セッションの期限が切れています", "ログインの有効期限が切れました。もう一度ログインしてください。"],
  ["最後のAdminは削除できません", "管理者が1人しかいません。先に別の人を管理者にしてください。"],
  ["最後のAdminは降格できません", "管理者が1人しかいません。先に別の人を管理者にしてください。"],
  ["role must be Admin or User", "管理者または一般を選んでください。"],
  ["groupName is required", "グループ名を入力してください。"],
  ["name is required", "名前を入力してください。"],
  ["指定されたグループIDが見つかりません", "グループが見つかりません。参加コードを確認してください。"],
  ["Invalid image data", "画像を読み込めません。別の画像を選んでください。"],
  ["Invalid image id", "画像が見つかりません。もう一度選んでください。"],
  ["dataUrl is required", "画像を選んでください。"],
  ["Request body is too large", "送るデータが大きすぎます。内容を減らしてもう一度お試しください。"],
]);

export const connectionMessage = "接続できません。インターネットの接続を確認して、もう一度お試しください。";

export function requestMessage(error: unknown) {
  const message = typeof error === "string" ? error : "";
  return messages.get(message) ?? (/[ぁ-んァ-ン一-龯]/.test(message) ? message : "処理ができませんでした。しばらく待ってからもう一度お試しください。");
}
