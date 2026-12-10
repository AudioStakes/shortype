# Shortype の改善候補

Shortype は、macOS のショートカットキーをクイズで練習し、学習結果をブラウザー内に保存するアプリです。
2026年10月22日時点のコミット 6c7587aaf41a59df6eba50bd660d4d1b636b675f を、主担当と6つのサブエージェントで監査しました。
想定した利用規模は、339問を個人のブラウザーで練習し、ときどき複数タブを使う範囲です。

確認できた改善候補は20項目です。
先に、誤った採点、保存結果の消失、画面操作の不具合、開発用依存関係の脆弱性を直す順序を勧めます。
その後、出題内容と開発基盤を更新し、互換コードを削除できます。
この監査ではアプリのソース、依存関係、公開設定を変更していません。

**監査と検証の範囲**

| 担当 | 調査した範囲 |
| --- | --- |
| 開発基盤 | package.json、lockfile、Node/npm、GitHub Actions、Vite、Vitest、TypeScript、Biome、UnoCSS、vendor |
| 学習状態 | 全モデル、セッション、ストア、localStorage、出題の重み、タイマー、関連テスト |
| キー入力 | キーの変換と照合、IME、配列、全画面、Keyboard Lock、ブラウザー判定 |
| UI | 全28コンポーネント、画面遷移、フォーカス、配色、狭い画面、関連テスト |
| 出題内容 | CSV、パーサー、生成処理、全339件のJSON、公式資料との照合 |
| セキュリティと性能 | 入出力、外部通信、HTMLへの挿入、解析、公開レスポンス、ビルド成果物 |
| 主担当 | 全体検証、実ブラウザーでの再現、重複と誤検知の除去、優先度の整理 |

追跡対象は135ファイルです。
ソースと設定を各担当に分担し、画像は用途と配信量を確認しました。
macOSの全166問について、現行OSで一問ずつ実際にキーを押す確認までは行っていません。

| 実行した検証 | 結果 |
| --- | --- |
| npm run check | 成功。Biomeで111ファイルを確認し、現在の対象範囲の型チェックも成功 |
| npm test | 15ファイル、104テストが成功 |
| npm run build | 成功 |
| 設定ファイルの独立した型チェック | 失敗。項目10に記載 |
| npm audit のlockfile検査 | 開発依存に high 1件、moderate 2件のパッケージ項目。項目1に記載 |
| 実ブラウザー | macOS版Chromeでツール選択のフォーカス消失、幅320pxでの表示崩れ、実際の配色を確認 |

ローカルの実行環境は Node 25.9.0 / npm 11.12.1 でした。
リポジトリが宣言する Node 24 と異なるため、上記のローカル結果は、Node 24 でのクリーンインストールを保証しません。
同じコミットの既存GitHub CIとVercelデプロイは成功しています。

**先に直す不具合と脆弱性**

**1. 開発サーバー用の依存関係に修正版がある**

- 対象：[Viteのlockfile](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/package-lock.json:3991)、[Vitestのlockfile](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/package-lock.json:4087)。開発とテストの実行に使います。
- 問題：Vite 8.0.16 は既知のファイルアクセス制限回避などの対象です。Vitestと内部のmocker 4.1.11にも修正版があります。ただし、このアプリの通常の Node テスト実行は、mockerの問題となるハンドラーを登録していません。
- 最小の修正：Viteを現行8系の8.3.5へ、Vitestを4.1.12へ更新し、内部パッケージをlockfileでそろえます。今回列挙されたViteの問題を解消する最低版は8.1.6です。
- 放置した場合：開発サーバーを動かす端末に既知の危険を残します。静的に公開した本番サイトが侵害されたという検出結果ではありません。

根拠：[Viteのファイルアクセスに関する勧告](https://github.com/vitejs/vite/security/advisories/GHSA-rq7h-c2jc-7f22)、[ViteのWindowsに関する勧告](https://github.com/advisories/GHSA-587h-7wmj-h5pm)、[Vitestの勧告](https://github.com/vitest-dev/vitest/security/advisories/GHSA-qxg6-89mg-rqv8)。

**2. Terminalの2問で、矢印キーをPageUp/PageDownとして教えている**

- 対象：[キー名の変換](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/constants/key-description-to-key-map.ts:49)、[元のCSV](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/data/shortcuts/terminal.csv:92)、[生成された問題](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/constants/shortcuts/terminal.json:1833)。問題ID168と169です。
- 問題：↓と↑を、それぞれPageDownとPageUpへ変換しています。正しい Shift+Command+ArrowDown をID168に入力しても、モデルが正解にしないことを再現しました。
- 最小の修正：対応をArrowDown/ArrowUpへ直し、JSONを再生成します。生成物との比較だけでなく、矢印キーになることを直接確認するテストを追加します。
- 放置した場合：利用者が正しい操作を入力しても不正解になり、別のキーを学習してしまいます。

根拠：[AppleのTerminalショートカット一覧](https://support.apple.com/guide/terminal/keyboard-shortcuts-trmlshtcts/mac)。

**3. 別のタブで練習すると、保存済みの学習結果を上書きする**

- 対象：[保存処理](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/stores/game-session-storage.ts:46)、[初期読み込み](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/stores/game.ts:18)。各タブが持つ履歴全体を保存しています。
- 問題：空の保存先からタブAとBを開き、Aで問題a、Bで問題bに回答すると、保存結果にbだけが残ります。「次から出題しない」設定も、後から操作したタブの内容で上書きされることを再現しました。
- 最小の修正：回答や除外の操作を、最新の保存状態に対する差分として反映し、他タブの変更も同期します。除外の解除もあるため、古い集合を単に結合するだけでは直りません。
- 放置した場合：複数タブを交互に使うだけで進捗を失い、除外した問題が復活します。

**4. 回答後のタイマーが、選び直したツールの問題を勝手に進める**

- 対象：[回答後の処理](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/shortcut-training-session-effects.ts:23)、[ツール変更](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/shortcut-training-session.ts:327)、[1秒の待機設定](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/stores/game.ts:38)。
- 問題：正解後、次へ進むまでの1秒以内にツールを変更しても、以前のコールバックが有効です。実際のUIコンポーネントを使い、Terminalの問題78を選んだ後に、追加のキー入力なしで問題173へ進むことを再現しました。
- 最小の修正：ツール変更や復元で問題を設定し直したとき、以前のタイマーを取り消すか、セッションの世代番号で無効にします。
- 放置した場合：切り替え直後の問題や正誤表示が予期せず変わります。ゼロ秒の待機で行う既存テストには、この境界の検証を追加する必要があります。

**5. 全画面不要の別解まで、全画面待ちで採点されなくなる**

- 対象：[別解のまとめ方](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/key-combinations.ts:18)、[全画面の判定](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/shortcut-training-session.ts:185)。Terminalの問題78と79が該当します。
- 問題：Command+N/TとControl+Command+N/Tを持つ問題で、前者が全画面必須だと問題全体を止めています。既存ルールで全画面不要とされるControl+Command+Nも、全画面外では採点されないことを再現しました。
- 最小の修正：実際に一致した別解ごとに、全画面が必要かを判定します。問題全体の案内は、使える別解がすべて全画面必須の場合に合わせます。someをeveryに変えるだけでは、制限のある別解の保護が足りません。
- 放置した場合：アプリが正解として提示する操作の一部を、正しく入力しても受け付けません。OSによる実際のキー配送は実機での追加確認が必要です。

**6. Keyboard Lockが使えなくても、全画面に入ると自己採点を使えなくする**

- 対象：[Keyboard Lockの呼び出し](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/utils/lock-keyboard.ts:3)、[採点分岐](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/shortcut-training-session.ts:246)、[ブラウザーAPIの型](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/types/interfaces.ts:7)。
- 問題：APIの不存在や失敗を呼び出し側に伝えず、全画面だけで予約キーを採点可能と判断します。Keyboard Lockなし、全画面あり、Command+Nの出題という条件では、Cで自己採点を開けず、不正解履歴が残るモデルの挙動を再現しました。
- 最小の修正：APIを利用できたかをセッションへ伝え、必要な機能が足りなければ自己採点を残します。型の戻り値も、実際のPromiseに合わせます。
- 放置した場合：非対応環境で続行した場合などに、解答不能な出題やブラウザー操作の発動につながります。API失敗時の実ブラウザー統合確認は未実施です。

根拠：[Keyboard Lockの仕様](https://wicg.github.io/keyboard-lock/)、[ChromeのAPI説明](https://developer.chrome.com/docs/capabilities/web-apis/keyboard-lock)。

**7. ツール選択後にキーボードフォーカスが失われる**

- 対象：[選択画面の切り替え](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/components/ToolsAndCategoriesModal.tsx:40)、[共通モーダル](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/components/Modal.tsx:43)。
- 問題：ツールのボタンを削除してカテゴリー画面へ切り替えますが、新しい画面へフォーカスを移しません。実際のChromeで「開く→Tab→Google ChromeでEnter」と操作し、フォーカスがダイアログ外のBODYへ移ることを確認しました。
- 最小の修正：画面の段階が変わった後に、新しい見出しか戻るボタンへフォーカスを移します。逆方向の遷移も確認し、この操作を実ブラウザーの回帰確認に含めます。
- 放置した場合：キーボード利用者や読み上げ利用者が、選択作業中の位置を見失います。

**8. 狭い画面でカテゴリー名とボタンが重なる**

- 対象：[カードの固定高](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/uno.config.ts:16)、[カテゴリーカード](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/components/CategoryCard.tsx:26)、[一括選択ボタン](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/components/CategorySelect.tsx:85)。
- 問題：80px固定のカードから、折り返した長い名前がはみ出します。幅320pxのChromeでは隣のカードへ文字が重なり、一括選択ボタンも縦長の細い形になることを確認しました。狭いウィンドウや拡大表示にも関わる問題です。
- 最小の修正：カードを最小高と余白で伸びる形にし、狭い画面では一括選択ボタンを縦に並べます。320px、拡大表示、通常のデスクトップ幅で再確認します。
- 放置した場合：カテゴリー名と選択状態を、対応する操作対象と結び付けにくくなります。

**9. 主操作の文字と、閉じるアイコンや選択状態の配色が薄い**

- 対象：[練習開始ボタン](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/components/CategorySelect.tsx:122)、[閉じるアイコン](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/components/Modal.tsx:75)、[選択状態の表示](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/components/CategoryCard.tsx:30)。
- 問題：開始ボタンは白文字と青500の組み合わせで3.678:1です。実ブラウザーで16px太字を確認したため、目標の4.5:1に届きません。白背景に対する閉じるアイコンは2.539:1、選択済みの緑は1.743:1、未選択の輪郭は1.474:1で、操作や状態を示す3:1に届きません。
- 最小の修正：既存の色指定を濃くします。候補は開始ボタンをblue-600、閉じる表示をgray-500、選択済み表示をgreen-700、未選択の輪郭をgray-500です。
- 放置した場合：コントラストを見分けにくい利用者が、主操作や選択状態を把握しにくいままです。

根拠：[W3Cの文字コントラスト](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)、[文字以外のコントラスト](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)。

**更新作業に合わせて直す開発基盤とデータ管理**

**10. 通常の型チェックが設定ファイルを検査していない**

- 対象：[checkコマンド](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/package.json:15)、[プロジェクト参照](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/tsconfig.json:21)、[Vite設定](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/vite.config.ts:1)。
- 問題：通常のtsc対象からvite.config.ts、uno.config.ts、test/setup.tsが漏れています。参照先を独立して検査すると、testオプションの型、Babelの型、unconfigの宣言でエラーになりました。
- 最小の修正：設定とテスト初期化を実際に検査する構成へ直します。Vitestの古い型参照をvitest/configへ直し、残りの宣言エラーも解消します。
- 放置した場合：設定に型エラーがあっても、CIとビルドの型チェックが成功したように見えます。

再現コマンドは `node_modules/.bin/tsc -p tsconfig.node.json --noEmit --composite false --incremental false` です。
根拠：[現在のVitest設定資料](https://vitest.dev/config/)。

**11. パッチ更新で不要になる互換用のvendorを保持している**

- 対象：[依存のoverride](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/package.json:20)、[ローカル依存](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/package.json:38)、[vendor](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/vendor/zimmerframe/package.json:6)。
- 問題：@preact/preset-vite 2.10.5のCommonJSとESMの境界に対応するため、Zimmerframeを複製しています。公式2.10.6は、この読み込みをネイティブの動的importへ直しています。複製側には、上流MITコードの著作権と許諾文のファイルもありません。
- 最小の修正：presetを2.10.6へ上げたうえで、override、直接のZimmerframe依存、vendorの4ファイルを削除します。削除を見送る場合は、上流のLICENSEを同梱する必要があります。
- 放置した場合：解消済みの互換処理と複製コードを保守し続けます。削除時には、クリーンインストール、ビルド、開発時のフック変換とHMRを確認します。

削減できるvendorは306行、直接の依存は1個です。
Zimmerframe自体は必要な間接依存として残るため、総依存数が1個減るとは限りません。
根拠：[preset 2.10.6の公式配布情報](https://registry.npmjs.org/@preact%2fpreset-vite/2.10.6)、[上流のLICENSE](https://github.com/sveltejs/zimmerframe/blob/v1.1.4/LICENSE)。

**12. Nodeとnpmの宣言、CI、説明がそろっていない**

- 対象：[実行環境の宣言](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/package.json:6)、[CIの環境設定](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/.github/workflows/lint_and_test.yml:18)、[導入手順](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/README.md:33)。
- 問題：宣言はNode 24とnpm 10.9.7ですが、CIはNode同梱のnpmをそのまま使います。現在のNode 24.22.1同梱はnpm 11.19.1です。READMEはNode要件を説明せず、CIのnpm ciと異なるnpm installを案内しています。
- 最小の修正：採用するNodeとnpmを明示して宣言とCIをそろえ、READMEにもNode要件とnpm ciを記載します。ローカルのNode 25はサポート終了済みで宣言範囲外なので、検証環境もそろえます。
- 放置した場合：新規導入とCIで異なる依存解決を使い、再現しにくいインストール結果を残します。

Node 24は2028年4月30日までのサポート対象であり、Nodeのメジャー更新を急ぐ必要はありません。
根拠：[Nodeのサポート表](https://nodejs.org/en/about/previous-releases)、[公式配布一覧](https://nodejs.org/dist/index.json)。

**13. GitHub Actionsが古いNode実行基盤の版を参照している**

- 対象：[checkoutとsetup-node](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/.github/workflows/lint_and_test.yml:13)。両方ともv4を使っています。
- 問題：v4のAction自体はnode20を宣言しています。GitHubは2026年9月にNode 20実行基盤を廃止し、Node 24へ強制移行しています。setup-node内でNode 24を選ぶ指定と、Action自身を動かすNodeは別です。
- 最小の修正：Node 24に対応した現行Actionへ更新します。調査時点の最新版はcheckout 7.0.1、setup-node 7.1.0であり、特にsetup-node v7の変更点を読んで更新します。
- 放置した場合：Runnerの互換措置に依存した状態が続きます。現在のCIが必ず失敗する、という指摘ではありません。

根拠：[GitHubのNode 20廃止告知](https://github.blog/changelog/2026-09-23-node-20-is-no-longer-available-in-github-actions/)、[checkoutのリリース](https://github.com/actions/checkout/releases/tag/v7.0.1)、[setup-nodeのリリース](https://github.com/actions/setup-node/releases/tag/v7.1.0)。

**14. 公式の出題内容と画面用語が更新されている**

- 対象：[macOSのCSV](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/data/shortcuts/mac.csv:92)、[TerminalのCSV](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/data/shortcuts/terminal.csv:80)、[全件掲載の説明](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/README.md:16)。
- 問題：macOSの問題266、270、273、275とTerminalの問題156には、古い「システム環境設定」「環境設定」「パネル」が残っています。Chromeの分割表示やページのリンクをメールにする操作など、現在の公式一覧にある未掲載の操作も確認しました。
- 最小の修正：CSVとカテゴリー表示名を現行資料に合わせ、JSONを再生成します。カテゴリー名は保存済みの設定にも使うため、名前の変更時は移行を行います。Fnなど自動判定できない操作の扱いと、READMEの掲載範囲もそろえます。
- 放置した場合：現在のUIにない名称で案内し、「公式のショートカットをすべて掲載」という説明と実際の範囲がずれたままになります。

確認した更新対象の例：

| 対象 | 現在の差分 |
| --- | --- |
| macOSの問題266/270/273/275 | 「ディスプレイ」「Mission Control」「サウンド」「キーボード」の設定という現行名に更新 |
| macOSのカテゴリー名 | 「システム環境設定のショートカット」の12問。保存設定との移行が必要 |
| Terminalの問題156 | 「ターミナル」環境設定から「ターミナル」設定へ更新 |
| Chrome | Command+Option+Nの分割表示、Command+Shift+Iのメール作成が未掲載 |
| macOS | Control+Command+Nの選択項目からの新規フォルダーが未掲載 |
| macOSのFn操作 | Fn+Q/A/C/D/N、Fn+Shift+Aなどが未掲載。既存実装ではFnを自動判定できないため、未対応としての表示や説明も必要 |
| 更新の記録 | CSVの近くに公式URLと確認対象のOS/Chrome版を記録し、次回の照合基準を残す |

根拠：[Chromeの公式一覧](https://support.google.com/chrome/answer/157179?hl=ja)、[AppleのMac一覧](https://support.apple.com/ja-jp/102650)、[AppleのTerminal一覧](https://support.apple.com/ja-jp/guide/terminal/trmlshtcts/mac)。
macOSの不足件数を全件確定したものではありません。
現行Mac資料とTerminal資料の両方を使い、OSの版や端末による違いを区別して更新します。

**15. CSVの壊れた入力を、生成処理が成功として受け入れる**

- 対象：[CSVパーサー](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/data/parse-csv.ts:54)、[生成への受け渡し](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/data/create-shortcuts.ts:11)。出題データを編集する際の入力境界です。
- 問題：閉じていない引用符で次の行を飲み込み、2問が1問になっても生成が成功します。余分なカンマでは列がずれ、Command+Cを意図した行が、修飾キーだけの自動採点問題になる例も再現しました。
- 最小の修正：引用符の閉じ忘れと、ヘッダーに対する列数の過不足を検出し、JSONを書く前に処理を止めます。再現した2ケースをテストに残します。
- 放置した場合：今回のカタログ更新時に、編集ミスをそのまま問題の削除や誤答へ変換します。現在チェックインされているCSVが、この壊れ方をしているという検出ではありません。

**16. CSVから問題を削除しても、生成物の同期テストが通る**

- 対象：[CSVとJSONの比較テスト](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/test/create-shortcut.test.ts:42)。同じ比較方法を3つのツールに使っています。
- 問題：CSV側の各行がJSONにあることだけを確認し、JSONに余分な問題が残っていないかを確認しません。CSVから問題1を除いた76行と、古い77件のJSONでも、現在の比較方法が成功することを再現しました。
- 最小の修正：変換した全レコードの配列と、JSON配列全体を比較します。項目2のようなキーの意味については、別途、期待値を直接指定します。
- 放置した場合：古い問題を削除する更新で、生成し忘れたJSONがそのまま公開されても検出できません。

**後回しにできる保存と入力の改善**

**17. 直近2回答しか使わないのに、全回答を保存し続ける**

- 対象：[履歴の追加と保存](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/shortcut-training-session-effects.ts:13)、[出題の重み](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/utils/weighted-sample.ts:29)。
- 問題：判定と出題頻度で使うのは履歴の有無と直近2回答ですが、配列には全回答を追加し、履歴全体を毎回保存します。10万回答の保存文字列は約50万文字になり、2回答に絞っても現在の重みが同じことを確認しました。
- 最小の修正：現在の機能を維持したまま、読み込み時と保存時に直近2回答へ切り詰めます。将来、全履歴を使う機能を追加するなら、その時点で保存設計を見直します。
- 放置した場合：学習に使わないデータと同期保存の仕事が増え続けます。現在の339問で、目立つ遅延や容量超過を実測した指摘ではありません。

**18. 無視した保存スキーマが、無関係な保存後に復活する**

- 対象：[スキーマ判定と書き込み](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/utils/local-storage-core.ts:87)。保存形式の版が合わないときに既定値を返します。
- 問題：schemaVersion=99の保存状態を最初は無視しますが、新しい回答だけを保存すると版が0へ変わります。再読み込みでは、以前無視したツール選択や除外設定まで受け入れることを再現しました。
- 最小の修正：非互換の形式を現在の版と宣言する前に、このアプリの対象キーを明示的に移行するか破棄します。最初の読み込みだけでなく、書き込み後の再読み込みもテストします。
- 放置した場合：形式が壊れた保存や、将来の版から戻した保存を使ったとき、読み込みごとに扱いが変わります。現在の対応版は0だけであり、発生頻度は他の保存バグより低いと判断します。

**19. キーボード配列を変更しても、初回の配列を使い続ける**

- 対象：[初回の初期化](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/views/GameView.tsx:43)、[配列のキャッシュ](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/utils/keyboard.ts:58)。
- 問題：配列を取得するのはマウント時だけです。US配列のKeyQ=qを保持したまま、配列変更後のKeyQ/key=aを渡すとqとして扱うことを再現しました。
- 最小の修正：配列の変更やページへの復帰時に、取得できる環境では配列を更新します。仕様案のlayoutchangeだけに依存する前に、現在のChromiumで配送を確認します。
- 放置した場合：開いたまま配列を切り替える利用者は、正しい入力を誤判定され、再読み込みが必要になります。物理キーボードを使うOS側の切り替えは追加検証が必要です。

根拠：[Keyboard Mapの配列変更イベント](https://wicg.github.io/keyboard-map/#layoutchange-event)。

**20. 出題候補の確認で、同じ集合を繰り返し作っている**

- 対象：[未回答候補の抽出](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/shortcut-training-session.ts:135)。回答済みかを調べるために、履歴のキーから集合を作っています。
- 問題：Terminalの候補を1回求めるだけで、339件の履歴から同じ集合を96回作ることを、実データへの計測で確認しました。
- 最小の修正：履歴Mapのhasを直接使い、集合を生成するヘルパーを削除します。
- 放置した場合：次の問題を選ぶたびに不要な割り当てが続きます。利用者に見える遅延は確認していないため、低優先度です。

**依存関係の更新一覧**

バージョンは2026年10月22日に公式npmレジストリで確認しました。
直接のレジストリ依存は、lockfileと現在のインストール済みバージョンが一致していました。
ただし、インストール済みツリーには余分なoptional/WASM関連パッケージが6個あり、クリーンなnpm ciの代用にはなりません。

| パッケージ | 現在のlockfile | 現行の宣言範囲での最新版 | 全体の最新版 | 更新の扱い |
| --- | --- | --- | --- | --- |
| preact | 10.29.2 | 10.29.8 | 11.0.1 | 10系更新と11移行を区別 |
| @biomejs/biome | 2.4.15 | 2.6.2 | 2.6.2 | 診断と整形の差分を確認 |
| @preact/preset-vite | 2.10.5 | 2.10.6 | 2.10.6 | 項目11と一緒に更新 |
| @types/node | 24.12.4 | 24.19.2 | 26.6.5 | 採用するNode 24に合わせて24系を維持 |
| happy-dom | 20.9.0 | 20.14.6 | 21.0.4 | テスト環境のメジャー更新を別に確認 |
| tsx | 4.22.3 | 4.23.15 | 4.23.15 | CSV生成処理で利用。不要な依存ではない |
| typescript | 6.0.3 | 6.0.3 | 7.0.2 | 下記の設定変更が必要 |
| unocss | 66.7.0 | 66.11.0 | 66.11.0 | 生成CSSと画面を確認 |
| vite | 8.0.16 | 8.3.5 | 8.3.5 | 項目1を優先 |
| vitest | 4.1.11 | 4.1.12 | 4.1.12 | 内部パッケージもそろえる |
| zimmerframe | ローカルの1.1.4相当 | ローカル複製 | 1.1.5 | 直接依存とvendorを削除可能 |
| npm | 宣言10.9.7 | 採用方針による | 12.2.0 | Nodeの最低版も併せて判断 |

確認元は各パッケージの公式レジストリです。
例：[Preact](https://registry.npmjs.org/preact/latest)、[Vite](https://registry.npmjs.org/vite/latest)、[Vitest](https://registry.npmjs.org/vitest/latest)、[TypeScript](https://registry.npmjs.org/typescript/latest)、[npm](https://registry.npmjs.org/npm/latest)。
将来このメモを使う場合は、最新版を再取得してください。

**メジャー更新で確認する箇所**

| 更新 | このリポジトリに関わる変更 | 確認範囲 |
| --- | --- | --- |
| Preact 11 | ESM専用の配布とuseEffectの後片付けの時機。ウィンドウのキーイベントとテストのアンマウントに関わる | マウント解除後のイベント、全テスト、ビルド、開発/HMR。削除APIの利用や、必須の全面書き換えは見つからなかった |
| happy-dom 21 | 外部CSSとiframeの取得が既定で無効になる。このリポジトリに該当する利用は見つからなかった | 既定の制限を維持して全テスト。Node 24は対応範囲内 |
| TypeScript 7 | baseUrlを受け付けず、ネイティブ実行ファイルとプラットフォーム別optionalパッケージになる | 項目10を解消し、TS6のうちにbaseUrlとignoreDeprecationsを削除。その後macOS/Ubuntuでnpm ci、型チェック、ビルド、エディターを確認 |
| npm 12 | 対応するNodeは22.22.2以上の22系、24.15.0以上の24系、または26以上 | Node 24.xという現在の宣言だけでは最低条件を満たさない。最低版とCIをそろえてからresolverの変更を確認 |

根拠：[Preact 11移行資料](https://preactjs.com/guide/v11/upgrade-guide/)、[happy-dom 21リリース](https://github.com/capricorn86/happy-dom/releases/tag/v21.0.0)、[TypeScript 7リリース](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)、[npm 12.2.0の対応環境](https://registry.npmjs.org/npm/12.2.0)。

TypeScript移行の具体的な対象は、[baseUrlと抑制設定](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/tsconfig.json:13)です。
既存pathsは既に相対指定を含むため、まずTS6でこれらを削除して解決できるか確認できます。
最新版への実際の更新、インストール、移行ビルドは、今回の監査では行っていません。

**小さな整理候補と追加検証**

20項目とは別に、次の2つは、関連箇所を直す際に削れる内部APIです。
単独の改修を急ぐ必要はありません。

- [defaultSessionDepsと返却する内部ヘルパー](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/shortcut-training-session.ts:91)：現在の呼び出し側は常に依存を渡し、返している内部ヘルパーにも外部利用がありません。
- [外へ返しているsaveResult](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/shortcut-training-session-effects.ts:125)：外部の呼び出しがなく、公開する必要がありません。

次は、コードや合成イベントでは懸念を確認しましたが、通常利用での不具合として確定していません。
確認済みの不具合と混ぜず、実機で再現してから修正内容を決めます。

| 検証する状況 | 現在分かっていること |
| --- | --- |
| IME変換中のキー | [入力フック](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/composables/use-keyboard-event-listener.ts:11)はisComposingを除外しない。Process/KeyRの合成イベントで除外操作へ到達したが、現在は文字編集UIがなく、自然なmacOS操作での発生は未確認 |
| グラフへマウスを重ねた状態でEscape | [グラフ](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/components/PieChart.tsx:157)のEscape処理はボタンにのみある。フォーカスがBODYにある場合はゲーム側へ届く可能性があるが、実際のhoverでの再現は未確認 |
| Commandを離した後やウィンドウ復帰 | [キー状態](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/src/models/key-combination.ts:98)に通常キーが残る合成例がある。macOSがkeyupを配送しない場合の表示を実機で確認する |
| Control+Tab | フックはTabを一律にpreventDefaultしない。ただしKeyboard Lock自身がブラウザー処理を抑える場合があり、勝手にタブが切り替わるとは断定できない |
| 初回のKeyboard Lock | MDNと仕様案でユーザー操作要件の説明に差がある。起動時呼び出しの拒否を現行Chromeで確認してから、再試行の必要性を決める |
| VoiceOver | グラフの説明表がボタンより前にある順序、Cで正解を開いた後の発見しやすさを確認する |

回帰確認を追加する際は、既存のhappy-domテストに加え、実ブラウザーでの小さな操作シナリオを残します。
[クリック用ヘルパー](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/test/dom-helpers.ts:85)は実ブラウザーのフォーカス移動やレイアウトを再現せず、[ゲームの主なテスト](/Users/satoudaisuke/src/github.com/AudioStakes/shortype/test/game-view.test.ts:114)はKeyboard.keyを置き換えるため、実際のキー変換との結合を検査していません。
まず項目2、5、6、7、8の再現を回帰確認に残せば、目的のないE2E基盤の拡張を避けられます。

**問題として採用しなかった箇所**

- 全339問は重複IDなしで、現在のCSVから全JSONを意味的に再生成できました。古い生成物が既に残っているという結果ではありません。
- Terminalの公式98行と収録96問の差は、同じコマンドの派生操作を既存2問にまとめているためでした。件数差だけで不足とは判定していません。
- Chromeの問題16にあるCommand+左右矢印は、ヘルプの記載が変わっていても、現行ChromiumのMac実装では対応が残っています。[Chromiumの実装](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/ui/views/event_utils.cc)
- 全画面へ入る前にKeyboard Lockを呼ぶ順序は、仕様が勧める使い方です。順序だけを古い不具合とは判定していません。
- 古いChrome 130の記事にあったKeyboard Lockの権限変更は、2026年3月の公式更新で導入中止とされています。過去の記事を根拠に権限問い合わせを追加する必要はありません。[更新済みの公式告知](https://developer.chrome.com/blog/keyboard-lock-pointer-lock-permission)
- MacのChrome/Edgeを対象にする方針、既定のUS配列、Fnなどの検出不能キーは、製品の対象範囲とブラウザー制約を踏まえて扱います。対応OSを増やす作業は別途判断します。
- Cloudflare解析の本番URL限定、重複防止、学習記録を送らないアプリ側の処理を確認しました。同じコミットの本番で計測先への通信とダッシュボードの初回1訪問/1ページビューも確認済みです。
- HTMLを直接挿入する処理、動的な外部送信先、公開されたアプリ用秘密情報は見つかりませんでした。CSPの追加や認証基盤の導入を、今回確認した不具合としては挙げていません。
- 現在のJavaScriptは215,440バイト、gzipで43,366バイト、CSSは21,456バイト、gzipで4,384バイトでした。この規模だけを理由に遅延読み込みやキャッシュ基盤を増やす必要は見つかりませんでした。
- 閉じたAboutの画像は、モーダルがnullを返すため初回DOMに追加されません。現在のPreact/UnoCSSを別のフレームワークへ置き換える根拠も見つかりませんでした。

優先するのは、項目1から9の修正と、それを検出する小さな回帰確認です。
出題内容の一括更新では、項目15と16を先に直し、保存済みカテゴリー設定の移行も含めて項目14を進める順序が適切です。
削減できるものは、vendorの306行と直接依存1個に加え、未使用の内部APIと集合の再生成です。

未確認：新しい依存でのクリーンインストールと移行、物理キーボードでの全ショートカット、VoiceOver、実際の保存容量上限、長時間利用の性能、Cloudflare/Vercelアカウントのアクセス制御、解析通信を遮断した実ブラウザーでの動作。
コードの静的確認と限定した再現検証の範囲であり、全環境の安全性や全ショートカットの正しさを保証する監査ではありません。
