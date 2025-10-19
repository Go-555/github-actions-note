# JSON Parsing Error Fix - 詳細説明

## 問題の概要 (Problem Summary)

GitHub ActionsのワークフローでAI（Google GeminiやClaude）が生成したJSONをパースする際に、以下のようなエラーが発生していました：

```
SyntaxError: Unexpected token '`', "```json ... is not valid JSON"
```

### 原因 (Root Cause)

AIがJSONを生成する際、Markdownのコードブロック記法で囲んで返答することがあります：

**問題のある出力例:**
```json
{
  "title": "記事のタイトル",
  "draftBody": "本文..."
}
```

または

```
`{"title": "記事のタイトル", "draftBody": "本文..."}`
```

これらはMarkdown表示では正しいですが、生のJSONとしてパースすると失敗します。

## 修正内容 (Changes Made)

### 1. note.yaml の修正

**変更箇所:** `post` ジョブの "Decode Final JSON and Post" ステップ

**修正内容:**
- JSON文字列からMarkdownコードブロックマーカーを除去するサニタイゼーション処理を追加
- 以下のパターンを検出して除去：
  - ` ```json\n{...}\n``` ` (Markdownコードブロック with json)
  - ` ```\n{...}\n``` ` (Markdownコードブロック without json)
  - `` `{...}` `` (単一バッククォート)
- エラー発生時のデバッグ情報を詳細に出力
- サニタイズ前後の内容を `final.json.cleaned` と `final.json.decode_error.txt` に保存

**サニタイゼーション処理の流れ:**
```javascript
// 1. トリム
finalJsonString = finalJsonString.trim();

// 2. Markdownコードブロック除去
if (finalJsonString.startsWith('```')) {
  const lines = finalJsonString.split('\n');
  lines.shift(); // 最初の行（```json または ```）を削除
  if (lines[lines.length - 1].trim() === '```') {
    lines.pop(); // 最後の行（```）を削除
  }
  finalJsonString = lines.join('\n').trim();
}

// 3. 単一バッククォート除去
if (finalJsonString.startsWith('`') && finalJsonString.endsWith('`')) {
  finalJsonString = finalJsonString.slice(1, -1).trim();
}

// 4. パース
finalJson = JSON.parse(finalJsonString);
```

**追加したデバッグ機能:**
- パース失敗時に生データとサニタイズ後のデータを表示
- デバッグファイルを自動生成してアーティファクトとしてアップロード
- 新しいステップ "Upload debug files" を追加（失敗時のみ実行）

### 2. note-perplexity.yaml の修正

**変更箇所:** `post` ジョブの "Restore final" ステップ

**修正内容:**
- シェルコマンドを使用してJSONをサニタイズ
- `sed` コマンドでコードブロックマーカーを除去
- `jq` を使用してJSON検証を実施
- 検証失敗時に生データとサニタイズ後のデータを表示

**サニタイゼーション処理の流れ:**
```bash
# 1. Base64デコード
echo "$FINAL_B64" | base64 -d > final.json.raw

# 2. 最初の行が ```で始まる場合は削除、最後の行が```の場合も削除
cat final.json.raw | sed -e '1{/^```/d}' -e '$s/```$//' | sed '/^[[:space:]]*$/d' > final.json.tmp

# 3. 単一バッククォートチェック
if head -n1 final.json.tmp | grep -q '^`' && tail -n1 final.json.tmp | grep -q '`$'; then
  sed '1s/^`//' final.json.tmp | sed '$s/`$//' > final.json
else
  mv final.json.tmp final.json
fi

# 4. JSON検証
if ! jq empty final.json 2>/dev/null; then
  # エラー表示して終了
  exit 1
fi
```

### 3. .gitignore の更新

**追加した除外パターン:**
```
# Debug files
final.json.cleaned
final.json.decode_error.txt
final.json.raw
final.json.tmp
```

これにより、デバッグ用の一時ファイルがリポジトリにコミットされることを防ぎます。

## テスト結果 (Test Results)

サニタイゼーションロジックをローカルでテストした結果、以下のケースすべてで正常に動作することを確認しました：

1. ✓ 正常なJSON（ラッピングなし）
2. ✓ ````json` で囲まれたJSON
3. ✓ ```` ``` ```` で囲まれたJSON
4. ✓ 単一バッククォートで囲まれたJSON
5. ✓ 余分な空白を含むJSON
6. ✓ 不正なJSON（エラーを正しく検出）

## 今後のワークフロー実行時の動作

### 成功時
- JSONが正常にパースされ、記事がnote.comに投稿されます
- 従来通りの動作になります

### 失敗時
- エラーメッセージに詳細な情報が表示されます：
  - パースエラーの内容
  - 生データの最初の500文字
  - サニタイズ後のデータの最初の500文字
- GitHub Actionsのアーティファクトに以下のファイルがアップロードされます：
  - `final.json` - 生のJSONファイル
  - `final.json.cleaned` - サニタイズ後のJSONファイル  
  - `final.json.decode_error.txt` - 詳細なエラー情報

## 使用方法 (How to Use)

特別な操作は不要です。次回のワークフロー実行時から、自動的に修正が適用されます。

もしJSONパースエラーが発生した場合：
1. GitHub Actionsの実行ログを確認
2. "Upload debug files" ステップからアーティファクトをダウンロード
3. デバッグファイルの内容を確認して問題を特定

## 技術的な詳細 (Technical Details)

### なぜAIはJSONをMarkdownで囲むのか？

大規模言語モデル（LLM）は、トレーニングデータの影響で、コードや構造化データをMarkdownのコードブロックで囲む傾向があります。これは人間がドキュメントを読む際には便利ですが、プログラムでパースする際には問題となります。

### 修正の安全性

この修正は以下の点で安全です：
1. 既に正しいJSON（ラッピングなし）に対しても正常に動作
2. サニタイゼーション前の内容を保持（デバッグ用）
3. パース失敗時は適切にエラーを報告
4. 既存の機能を壊さない（後方互換性あり）

## 参考資料 (References)

- [GitHub Issue Discussion](https://github.com/kawakoku-design/github-actions-note/issues)
- [Markdown Specification](https://spec.commonmark.org/)
- [JSON Specification](https://www.json.org/)

---

**作成日:** 2025-10-19  
**対応ブランチ:** `copilot/fix-syntax-error-final-json`
