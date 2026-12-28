# Kaji 做裝速查

Path of Exile 2 的做裝參考浮窗。在遊戲裡指著裝備按 Ctrl+C，浮窗第一行直接說該繼續敲還是可以停手，下面列出已有的詞綴、剩下的格數，以及前後綴各前 10 大項和出現機率。

- 還缺的目標標「推薦」。
- 相似或互斥的詞綴併成一大項，預設收合，點標題展開。
- 鮮血標記、褻瀆等特殊取得的詞綴自成一項，用不同顏色標明取得方式，一起排名。
- 右下角的星星是推薦頁，清單是完整詞綴頁：依取得方式分區（基礎、鮮血標記、符文、褻瀆、精髓等），列出這類裝備的每一條詞綴。
- 每條詞綴都能點開，看全部階級需要的物等、數值範圍和機率。

## 使用

1. 到 [Releases](https://github.com/ShiroOYuki/kaji/releases/latest) 下載 `Kaji-Setup-x.y.z.exe` 安裝。程式沒有數位簽章，Windows 可能會跳出 SmartScreen 警告。
2. 遊戲設成「視窗化全螢幕」。
3. 指著裝備按 **Ctrl+C** 顯示浮窗。每敲一次都要重新按，浮窗才會更新。這是唯一的觸發鍵，可以在設定裡改。珠寶、藥劑、護符這類還不支援的物品，浮窗會顯示讀到的類別和基底。
4. Ctrl+C 複製的文字分不出前後綴，也沒有數值範圍：已有詞綴的裝備算不出剩幾格，附加物理傷害這類相鄰階級會重疊的詞綴會寫成「T1–T2」。把快捷鍵改成 **Ctrl+Alt+C** 就有完整資料。改成 Alt+K 這類其他按鍵時，Kaji 會替你向遊戲送出 Ctrl+Alt+C，指著同一件再按一次會關閉浮窗。
5. 點浮窗以外的地方、按背包鍵（預設 I）或 Esc 會關閉浮窗。按「釘選」後點擊不會關，Esc 和背包鍵仍然會。按住 Shift 或 Ctrl 點擊不會關，方便連續使用通貨。點完浮窗或關閉後，焦點會自動回到遊戲，可以直接按 Ctrl+C。
6. 不看裝備時，可以從系統匣圖示的選單顯示或隱藏浮窗。關閉主視窗後 Kaji 會留在系統匣。

依 [GGG 的第三方工具規範](https://www.pathofexile.com/developer/docs/index#policy)，每按一次鍵最多送出一次複製、讀一次剪貼簿，沒按鍵就不讀內容，只看剪貼簿的變動序號。快捷鍵是 Ctrl+C 或 Ctrl+Alt+C 時由遊戲自己複製，Kaji 不送出按鍵；設成其他鍵時，只有使用中的視窗是遊戲才會送出一次 Ctrl+Alt+C。Kaji 不攔截按鍵，不讀取遊戲記憶體。查價器會用程式模擬 Ctrl+C，所以 Kaji 用 Windows 的 Raw Input 分辨 C 是不是鍵盤裝置按的；用 AutoHotkey 或 Steam 輸入等軟體模擬的 Ctrl+C 也因此不算，請把快捷鍵改成其他鍵。如果遊戲以系統管理員身分執行，Kaji 也要用系統管理員身分開啟才能運作。

配方存在 `%APPDATA%\kaji\recipes`，一份一個 JSON 檔，格式和「匯出 JSON」相同。改動內建配方會另存一份，刪掉那份就回到內建版本。

配方的「停手目標」決定浮窗的結論，每個目標是「從幾個大項裡任選 n 條」，例如 2 條抗性。內建配方已放了預設值，可以在主視窗的「編輯配方資料」修改。

## 設定

主視窗右上角的「設定」或浮窗頂部的齒輪都能打開設定頁（齒輪直接顯示在浮窗裡，按「回到詞綴」返回），改了就存：一般（介面語言、開機啟動）、快捷鍵、浮窗（位置、文字大小、不透明度、自動關閉、釘選）、清單（每側幾項、大項預設展開、要顯示的特殊取得方式）、配方與備份（各類裝備的預設配方、匯入、備份）、Agent 連線，以及關於（版本、資料來源、授權、隱私權政策、服務條款）。

介面有繁體中文和英文，預設跟著系統。中文版和英文版遊戲的裝備文字都能讀，不受介面語言影響。你自己寫的配方、遊戲複製出來的詞綴文字和 MCP 的說明不會翻譯。

## 讓 Agent 做配方（MCP）

Kaji 附一個本機 MCP 伺服器，讓你自己的 Agent（Claude Desktop、Claude Code 或其他支援 MCP 的工具）讀配方說明、JSON 格式和詞綴資料，檢查後把配方送進 Kaji。

1. 在主視窗的「設定」找到「Agent 連線」，按「複製連線設定」貼進 Agent 的 MCP 設定檔，或按「複製 Claude Code 指令」到 PowerShell 執行。不必另外安裝 Node。
2. 重新啟動 Agent，請它做配方，例如「幫我做一份冰法戒指的 Kaji 配方」。
3. 主視窗上方會出現 Agent 送來的配方，按「加入」才生效。可以在設定裡改成直接加入，或關閉整個連線。

| 工具 | 用途 |
| --- | --- |
| `get_recipe_guide` | 配方規則與 JSON 格式，內容就是 kaji-recipe skill |
| `list_item_classes`、`list_mods` | 裝備類別、基底、詞綴 |
| `list_recipes`、`get_recipe` | 現有配方 |
| `validate_recipes` | 只檢查，不存檔 |
| `save_recipes` | 檢查後送進 Kaji |

### 核心原則：MCP 保持中立

**Kaji 的 MCP 不管使用者的資料來源。** 它只提供格式、說明和詞綴資料，並檢查、收下配方。它不連任何網站，也不指定、不檢查、不限制 Agent 從哪裡取得資料。查 build 是使用者和自己的 Agent 的事，說明裡只提醒「請遵守來源網站的規定」，配方的來源連結可填可不填。之後修改 MCP 或 skill 都要守住這項原則。

不用 MCP 的話，可以用主視窗的「給 AI 的說明」，或在 Claude 安裝 `dist/kaji-recipe.skill`。

## 更新

Kaji 啟動時和每天各一次，向 GitHub Releases 查詢最新版本。有新版時會跳一次通知，主視窗上方和浮窗的齒輪也會標示，按下去到 GitHub 下載安裝檔，不會自動安裝。可以在設定的「關於」關閉。repo 寫在 `src/shared.ts` 的 `UPDATE_REPO`，發布時 tag 用 `v` 加版本號，例如 `v1.5.1`；草稿和預先發行版不會通知。

## 開發

需要 Node 24。

| 指令 | 用途 |
| --- | --- |
| `npm install` | 安裝相依套件，第一次還要執行 `npx install-electron` |
| `npm run dev` | 開發模式 |
| `npm test`、`npm run typecheck` | 單元測試、型別檢查 |
| `node tests/e2e.mjs [Kaji.exe]` | 啟動程式走一遍主要流程，要先 `npm run build` |
| `npm run dist` | 打包安裝檔 |
| `npm run data` | 重新產生 `data/mods.json`，加 `-- --fetch` 會重新下載來源 |
| `npm run icon` | 由 `build/icons/` 的 SVG 重新產生程式 icon |
| `npm run rank` | 重新產生內建配方 `data/recipes.json`，排序規則寫在 `tools/rank.mjs` |
| `npm run skill` | 重新產生 `dist/kaji-recipe.skill` |

- `src/core`：配方驗證、權重、物品解析與排序。沒有相依套件，桌面程式和 skill 共用。
- `src/core/i18n.ts`、`src/core/lang`：多語介面。程式裡用 `tr('中文原文')`，譯文以中文原文當鍵值。要加語言，就在 `lang` 放一份對照表，並加進 `i18n.ts` 的 `LANGUAGES` 和 `TABLES`，再到 `matchLang` 決定哪些系統語言要用它。`tests/i18n.test.ts` 會檢查英文有沒有漏翻。
- `docs/legal`：隱私權政策和服務條款的草稿，中英各一份，直接顯示在設定頁。程式讀取的資料有變動時要一起改。
- `src/main`：視窗、剪貼簿、快捷鍵、存檔。
- `src/mcp`：MCP 伺服器，打包成 `out/mcp/server.cjs`，由 Kaji.exe 以 Node 模式執行。送來的配方先放在 `%APPDATA%\kaji\inbox`，主程式確認後才存進 `recipes`。
- `src/renderer`：React 畫面，浮窗是 `Overlay.tsx`，主視窗是 `Workbench.tsx`。
- `data/mods.base.json`：詞綴階級與權重的原始資料；`data/mods.json` 是補上官方中文、互斥群組和特殊來源詞綴後的結果，不要手改。
- `tools/prototype`：網頁版 prototype 和當時產生資料的腳本，只留作參考。

## 授權

程式碼採用 GNU AGPL-3.0（`AGPL-3.0-only`），全文在 `LICENSE`，安裝後在程式資料夾的 `LICENSE.txt`。每個 Release 的 tag 就是該版安裝檔對應的原始碼。

**`data` 裡取自 poe2db 的資料不在 AGPL 範圍內**，依 CC BY-NC-SA 3.0 授權：要標示來源、不能作商業用途、改作要用相同授權。

## 資料來源

- 詞綴階級：Path of Building PoE2 的 1.0 資料。
- 權重：poe2db 的社群資料，經 POE2_HTC（AGPL-3.0）和 LazyPoe2（GPL-3.0）整理。只取用數值，沒有取用程式碼。GGG 沒有公布權重，標「約」的是推估值。陷阱沒有任何權重資料，全部用其他武器的相同詞綴推估。
- 特殊來源詞綴（鮮血標記、汙染附魔、精髓、合金、特殊符文、異界）與互斥群組：poe2db 編年史（CC BY-NC-SA 3.0）。編年史沒有三屬性頭盔、手套、鞋子的頁面，這三類的特殊詞綴取同部位其他六種的交集，可能有漏。
- 沒有收錄裝進插槽的符文、靈魂核心、魔偶，它們不是詞綴。
- 內建排序：依 1.0 攻略與 poe.ninja 的公開使用率總表判斷。poe.ninja 的角色與裝備資料不開放第三方使用，所以沒有詞綴使用率統計。
- 中文：官方交易站，基底名稱取自 poe2db 編年史（CC BY-NC-SA 3.0）。
- 字型：Noto Sans TC（OFL）。

各項授權與標示整理在 `NOTICE.md`，隨附套件的授權全文在 `THIRD-PARTY-LICENSES.txt`（由 `node tools/licenses.mjs` 產生，更新相依套件後要重跑）。隱私權政策和服務條款仍是草稿，還沒經過法律審閱。

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

本工具與 Grinding Gear Games 無關，也未獲其認可。
