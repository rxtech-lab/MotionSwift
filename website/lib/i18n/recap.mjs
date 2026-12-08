import {defaultLocale,locales} from './routing.mjs';
import {selectMessages} from './select.mjs';

const recap = {
  // Page metadata
  metaTitle: [
    'GitHub Recap — your year in code, as a film',
    'GitHub Recap — 将你的代码年度回顾剪成一部短片',
    'GitHub Recap — 將你的程式碼年度回顧剪成一部短片',
    'GitHub Recap — コードの1年を1本の映像に',
  ],
  metaDescription: [
    'Turn a year of GitHub contributions into a personalized 30-, 60-, or 90-second video, rendered in your browser.',
    '把一整年的 GitHub 贡献变成专属的 30、60 或 90 秒视频，全程在浏览器中渲染。',
    '把一整年的 GitHub 貢獻變成專屬的 30、60 或 90 秒影片，全程在瀏覽器中算繪。',
    '1年間の GitHub コントリビューションを、ブラウザーでレンダリングする 30・60・90 秒のオリジナル動画に。',
  ],
  metaImageAlt: [
    'GitHub Recap — a contribution calendar spelling RECAP above a video timeline',
    'GitHub Recap — 视频时间轴上方由贡献日历拼出的 RECAP 字样',
    'GitHub Recap — 影片時間軸上方由貢獻日曆拼出的 RECAP 字樣',
    'GitHub Recap — 動画タイムラインの上に RECAP と描かれたコントリビューションカレンダー',
  ],

  // Header & Auth
  backToExamples: ['Back to examples', '返回示例', '返回範例', 'サンプルに戻る'],
  savedLocally: ['Saved locally', '已本地保存', '已本機儲存', 'ローカル保存済み'],
  savedLocallyTitle: [
    'Modifications are stored locally in your browser',
    '修改内容保存在当前浏览器本地',
    '修改內容儲存在目前瀏覽器本機',
    '変更はこのブラウザーにローカル保存されます',
  ],
  signIn: ['Sign in', '登录', '登入', 'ログイン'],
  signOut: ['Sign out', '退出登录', '登出', 'ログアウト'],
  language: ['Language', '语言', '語言', '言語'],
  loginUnavailable: [
    'GitHub sign-in is unavailable on this site. You can still try the sample.',
    '此站点暂不支持 GitHub 登录。你仍可以体验示例回顾。',
    '此網站暫不支援 GitHub 登入。你仍可體驗範例回顧。',
    'このサイトでは GitHub ログインを利用できません。サンプルでお試しいただけます。',
  ],
  loginCancelled: [
    'GitHub sign-in was cancelled.',
    '已取消 GitHub 登录。',
    '已取消 GitHub 登入。',
    'GitHub ログインをキャンセルしました。',
  ],
  loginExpired: [
    'Your sign-in request expired. Sign in again to continue.',
    '登录请求已过期，请重新登录以继续。',
    '登入請求已過期，請重新登入以繼續。',
    'ログインリクエストの有効期限が切れました。再度ログインしてください。',
  ],
  loginFailed: [
    'GitHub sign-in did not finish. Please try again.',
    'GitHub 登录未完成，请重试。',
    'GitHub 登入未完成，請再試一次。',
    'GitHub ログインを完了できませんでした。もう一度お試しください。',
  ],
  loadActivityError: [
    'Could not load GitHub activity.',
    '无法加载 GitHub 活动数据。',
    '無法載入 GitHub 活動資料。',
    'GitHub アクティビティを読み込めませんでした。',
  ],
  saveStorageError: [
    'Could not save changes to browser storage.',
    '无法将更改保存到浏览器存储。',
    '無法將變更儲存到瀏覽器儲存空間。',
    'ブラウザーストレージに変更を保存できませんでした。',
  ],
  signOutError: [
    'Could not sign out. Try again.',
    '退出登录失败，请重试。',
    '登出失敗，請再試一次。',
    'ログアウトできませんでした。もう一度お試しください。',
  ],
  signingOut: ['Signing out…', '正在退出登录…', '正在登出…', 'ログアウト中…'],
  loadingRecap: ['Loading recap…', '正在加载年度回顾…', '正在載入年度回顧…', 'リキャップを読み込み中…'],
  resetNotice: ['Reset recap back to defaults.', '已将回顾重置为默认设置。', '已將回顧重設為預設值。', 'リキャップを初期設定に戻しました。'],
  updatedNotice: ['Recap updated and saved locally.', '回顾已更新并保存在本地。', '回顧已更新並儲存於本機。', 'リキャップを更新してローカルに保存しました。'],
  restoredNotice: ['Restored default recap.', '已恢复默认回顾。', '已還原預設回顧。', 'デフォルトのリキャップに戻しました。'],
  resetConfirm: [
    'Reset your local customizations, edits, and generated media back to the default recap?',
    '确定要将本地自定义设置、编辑内容和生成的媒体重置为默认回顾吗？',
    '確定要將本機自訂設定、編輯內容與產生的媒體重設為預設回顧嗎？',
    'ローカルのカスタマイズ、編集内容、生成メディアをデフォルトのリキャップに戻しますか？',
  ],
  retry: ['Retry', '重试', '重試', '再試行'],
  dismiss: ['Dismiss', '关闭', '關閉', '閉じる'],

  // Hero
  yearInReview: ['Year in review', '年度回顾', '年度回顧', '年間振り返り'],
  heroTitleLead: ['Your year in code, ', '你的代码这一年，', '你的程式碼這一年，', 'コードの1年を、'],
  heroTitleAccent: ['cut into a film.', '剪成一部短片。', '剪成一部短片。', '1本の映像に。'],
  heroSubtitleSignedIn: [
    '{total} contributions in {year} · Apple-style Magic Move transitions, rendered in your browser.',
    '{year} 年共 {total} 次贡献 · Apple 风格神奇移动转场，浏览器本地渲染。',
    '{year} 年共 {total} 次貢獻 · Apple 風格神奇移動轉場，瀏覽器本機算繪。',
    '{year} 年のコントリビューション {total} 件 · Magic Move トランジションでブラウザー内レンダリング。',
  ],
  heroSubtitleSample: [
    'Turn your GitHub year into a cinematic film with Magic Move transitions — customize or chat with Flowcy to edit scenes, audio, images, and video.',
    '用神奇移动转场将你的 GitHub 这一年变成电影感短片 —— 自由自定义，或与 Flowcy 对话编辑场景、音频、图像和视频。',
    '用神奇移動轉場將你的 GitHub 這一年變成電影感短片 —— 自由自訂，或與 Flowcy 對話編輯場景、音訊、圖像與影片。',
    'Magic Move トランジションで GitHub の1年をシネマティックな映像に。カスタマイズや Flowcy とのチャットでシーン・音声・画像・動画を編集できます。',
  ],

  // Stage & Player
  recapPreview: ['Recap preview', '回顾预览', '回顧預覽', 'リキャッププレビュー'],
  sampleRecap: ['Sample recap', '示例回顾', '範例回顧', 'サンプルリキャップ'],
  preparingRecap: ['Preparing your recap', '正在准备回顾', '正在準備回顧', 'リキャップを準備中'],
  voiceoverMix: ['Voiceover mix', '配音混音', '配音混音', 'ボイスオーバーミックス'],
  customAudio: ['Custom audio', '自定义音频', '自訂音訊', 'カスタム音声'],
  clipsCount: ['{count} clips', '{count} 个片段', '{count} 個片段', '{count} クリップ'],
  videoScenes: ['Video scenes', '视频场景', '影片場景', '動画シーン'],
  reset: ['Reset', '重置', '重設', 'リセット'],
  customize: ['Customize', '自定义', '自訂', 'カスタマイズ'],
  exportSample: ['Export sample', '导出示例', '匯出範例', 'サンプルをエクスポート'],
  exportVideo: ['Export video', '导出视频', '匯出影片', '動画をエクスポート'],

  // Player controls
  play: ['Play', '播放', '播放', '再生'],
  pause: ['Pause', '暂停', '暫停', '一時停止'],
  replay: ['Replay', '重播', '重播', 'もう一度再生'],
  stop: ['Stop', '停止', '停止', '停止'],
  mute: ['Mute', '静音', '靜音', 'ミュート'],
  unmute: ['Unmute', '取消静音', '取消靜音', 'ミュート解除'],
  fullScreen: ['Full screen', '全屏', '全螢幕', 'フルスクリーン'],
  exitFullScreen: ['Exit full screen', '退出全屏', '結束全螢幕', 'フルスクリーン解除'],
  seek: ['Seek', '拖动进度', '拖曳進度', 'シーク'],
  previewPosition: ['Preview position', '预览位置', '預覽位置', 'プレビュー位置'],
  playerLabel: ['{name} player', '{name} 播放器', '{name} 播放器', '{name} プレーヤー'],
  videoPreviewLabel: ['{name} video preview', '{name} 视频预览', '{name} 影片預覽', '{name} 動画プレビュー'],
  soundtrackPlaybackError: [
    'The browser could not play the soundtrack.',
    '浏览器无法播放配乐。',
    '瀏覽器無法播放配樂。',
    'ブラウザーでサウンドトラックを再生できませんでした。',
  ],

  // Bento stats & heatmap
  contributionHighlights: ['Contribution highlights', '贡献亮点', '貢獻亮點', 'コントリビューションハイライト'],
  contributions: ['Contributions', '贡献数', '貢獻數', 'コントリビューション'],
  avgPerActiveDay: ['{avg} / active day', '活跃日均 {avg} 次', '活躍日均 {avg} 次', '稼働日平均 {avg} 件'],
  activeDays: ['Active days', '活跃天数', '活躍天數', '稼働日数'],
  activeWeeksOf: ['{active} of {total} weeks', '{active} / {total} 周活跃', '{active} / {total} 週活躍', '{total} 週中 {active} 週'],
  longestStreak: ['Longest streak', '最长连续', '最長連續', '最長連続'],
  daysUnit: ['days', '天', '天', '日'],
  noStreakYet: ['No streak yet', '暂无连续记录', '尚無連續紀錄', '連続記録なし'],
  busiestDay: ['Busiest day', '最忙一天', '最忙一天', '最多の日'],
  contributionsCount: ['{count} contributions', '{count} 次贡献', '{count} 次貢獻', '{count} 件のコントリビューション'],
  noActivity: ['No activity', '暂无活动', '尚無活動', 'アクティビティなし'],
  peakWeekday: ['{weekday} peak', '{weekday} 最活跃', '{weekday} 最活躍', '{weekday}がピーク'],
  weekdays: ['Weekdays', '工作日', '平日', '平日'],
  weekends: ['Weekends', '周末', '週末', '週末'],
  techStackImpact: ['Tech stack & impact', '技术栈与影响力', '技術堆疊與影響力', '技術スタックとインパクト'],
  reposStarsMeta: ['{repos} repos · ★ {stars}', '{repos} 个仓库 · ★ {stars}', '{repos} 個儲存庫 · ★ {stars}', '{repos} リポジトリ · ★ {stars}'],
  signInLanguages: [
    'Sign in with GitHub to inspect your language breakdown.',
    '登录 GitHub 以查看你的编程语言分布。',
    '登入 GitHub 以查看你的程式語言分佈。',
    'GitHub にログインすると使用言語の内訳を確認できます。',
  ],
  contributionCalendar: ['Contribution calendar', '贡献日历', '貢獻日曆', 'コントリビューションカレンダー'],
  less: ['Less', '少', '少', '少'],
  more: ['More', '多', '多', '多'],
  contributionsInYear: ['{total} contributions in {year}', '{year} 年共 {total} 次贡献', '{year} 年共 {total} 次貢獻', '{year} 年のコントリビューション {total} 件'],
  countOnDate: ['{count} on {date}', '{date}：{count} 次贡献', '{date}：{count} 次貢獻', '{date}：{count} 件'],

  // Customize dialog & fields
  customizeRecap: ['Customize recap', '自定义回顾', '自訂回顧', 'リキャップをカスタマイズ'],
  contributionYear: ['Contribution year', '贡献年份', '貢獻年份', '対象年'],
  videoLanguage: ['Video language', '视频语言', '影片語言', '動画の言語'],
  matchSiteLanguage: ['Match page ({name})', '跟随页面（{name}）', '跟隨頁面（{name}）', 'ページに合わせる（{name}）'],
  cancel: ['Cancel', '取消', '取消', 'キャンセル'],
  applyChanges: ['Apply changes', '应用更改', '套用變更', '変更を適用'],
  fieldLength: ['Video length', '视频时长', '影片長度', '動画の長さ'],
  length30: ['30 seconds', '30 秒', '30 秒', '30 秒'],
  length30Desc: [
    'Calendar, activity overview, languages, repos and persona',
    '日历、活动概览、语言、仓库与开发者画像',
    '日曆、活動概覽、語言、儲存庫與開發者畫像',
    'カレンダー、活動概要、言語、リポジトリ、ペルソナ',
  ],
  length60: ['1 minute', '1 分钟', '1 分鐘', '1 分'],
  length60Desc: [
    'Adds quarterly velocity, weekday rhythm and busiest week',
    '增加季度趋势、星期节奏与最忙一周',
    '加入季度趨勢、星期節奏與最忙一週',
    '四半期ペース、曜日リズム、最多の週を追加',
  ],
  length90: ['1 minute 30 seconds', '1 分 30 秒', '1 分 30 秒', '1 分 30 秒'],
  length90Desc: [
    'Full monthly charts, first & latest commits, and milestones',
    '完整月度图表、首尾提交与年度里程碑',
    '完整月度圖表、首尾提交與年度里程碑',
    '月別チャート、最初と最後のコミット、マイルストーンを網羅',
  ],
  fieldTitle: ['Opening title', '片头标题', '片頭標題', 'オープニングタイトル'],
  defaultOpeningTitle: ['Year in code', '代码这一年', '程式碼這一年', 'コードの1年'],
  fieldTheme: ['Palette', '配色主题', '配色主題', 'カラーパレット'],
  themeLime: ['Lime', '青柠', '青檸', 'ライム'],
  themeOrchid: ['Orchid', '兰紫', '蘭紫', 'オーキッド'],
  themeGlacier: ['Glacier', '冰川', '冰川', 'グレイシャー'],
  fieldFormat: ['Video shape', '画面比例', '畫面比例', '画面サイズ'],
  formatLandscape: ['Landscape · 16:9', '横屏 · 16:9', '橫向 · 16:9', '横向き · 16:9'],
  formatPortrait: ['Portrait · 9:16', '竖屏 · 9:16', '直向 · 9:16', '縦向き · 9:16'],
  fieldTransitions: ['Transitions', '转场效果', '轉場效果', 'トランジション'],
  transitionMagic: ['Apple Magic Move', 'Apple 神奇移动', 'Apple 神奇移動', 'Apple Magic Move'],
  transitionCinematic: ['Cinematic Zoom', '电影缩放', '電影縮放', 'シネマティックズーム'],
  transitionSnappy: ['Crisp Cut', '利落切换', '俐落切換', 'クリスプカット'],
  fieldMusic: ['Soundtrack', '背景音乐', '背景音樂', 'サウンドトラック'],
  musicOn: ['Commit Rhythm', 'Commit Rhythm 配乐', 'Commit Rhythm 配樂', 'Commit Rhythm'],
  musicOff: ['Silent', '静音', '靜音', '無音'],

  // Flowcy Chat & Agent
  assistantRegion: ['Flowcy recap assistant', 'Flowcy 回顾助手', 'Flowcy 回顧助手', 'Flowcy リキャップアシスタント'],
  flowcyDirector: ['Flowcy Director', 'Flowcy 导演', 'Flowcy 導演', 'Flowcy ディレクター'],
  directorTag: ['Scenes · Audio · Image · Video', '场景 · 音频 · 图像 · 视频', '場景 · 音訊 · 圖像 · 影片', 'シーン · 音声 · 画像 · 動画'],
  clearChatHistory: ['Clear chat history', '清空聊天记录', '清除聊天記錄', 'チャット履歴をクリア'],
  minimizeChat: ['Minimize chat', '收起聊天', '收合聊天', 'チャットを折りたたむ'],
  chatEmptyPrompt: [
    'Chat with Flowcy to edit scenes, Magic Move transitions, colors, or generate custom images, voiceovers, and background videos. Changes are saved locally in your browser.',
    '与 Flowcy 对话以编辑场景、神奇移动转场、配色，或生成自定义图像、配音与背景视频。所有修改均保存在浏览器本地。',
    '與 Flowcy 對話以編輯場景、神奇移動轉場、配色，或產生自訂圖像、配音與背景影片。所有修改皆儲存於瀏覽器本機。',
    'Flowcy とチャットしてシーン、Magic Move トランジション、配色を編集したり、カスタム画像・ボイスオーバー・背景動画を生成できます。変更はブラウザーにローカル保存されます。',
  ],
  promptLabel: ['Ask Flowcy to update your recap video', '让 Flowcy 更新你的回顾视频', '讓 Flowcy 更新你的回顧影片', 'Flowcy にリキャップ動画の編集を依頼'],
  promptPlaceholder: [
    'Ask Flowcy to update scenes, transitions, audio, images, or video…',
    '让 Flowcy 修改场景、转场、音频、图像或视频…',
    '讓 Flowcy 修改場景、轉場、音訊、圖像或影片…',
    'シーン、トランジション、音声、画像、動画の編集を依頼…',
  ],
  hideConversation: ['Hide Flowcy conversation', '隐藏 Flowcy 对话', '隱藏 Flowcy 對話', 'Flowcy の会話を隠す'],
  openConversation: ['Open Flowcy conversation', '打开 Flowcy 对话', '開啟 Flowcy 對話', 'Flowcy の会話を開く'],
  toggleChatDrawer: ['Toggle chat drawer', '切换聊天抽屉', '切換聊天抽屜', 'チャットドロワーを切り替え'],
  gateCopy: [
    'Ask Flowcy to customize scenes, audio, images & video',
    '让 Flowcy 定制场景、音频、图像与视频',
    '讓 Flowcy 自訂場景、音訊、圖像與影片',
    'Flowcy でシーン・音声・画像・動画をカスタマイズ',
  ],
  quickSwitchLabel: ['Switch to Orchid & 30s', '切换兰紫配色与 30 秒', '切換蘭紫配色與 30 秒', 'オーキッド配色・30秒に変更'],
  quickSwitchPrompt: [
    'Switch the theme to Orchid, set length to 30 seconds, and update the opening title to "Shipped in style".',
    '把配色切换为兰紫（Orchid），时长设为 30 秒，并把片头标题改为“精彩交付”。',
    '把配色切換為蘭紫（Orchid），長度設為 30 秒，並把片頭標題改為「精彩交付」。',
    'テーマをオーキッドに変更し、長さを30秒にして、オープニングタイトルを「華麗にリリース」に更新してください。',
  ],
  quickImageLabel: ['Generate backdrop image', '生成背景图', '產生背景圖', '背景画像を生成'],
  quickImagePrompt: [
    'Generate a subtle dark futuristic neon grid backdrop image for the opening scene.',
    '为片头场景生成一张低调暗色未来感霓虹网格背景图。',
    '為片頭場景產生一張低調暗色未來感霓虹網格背景圖。',
    'オープニングシーン用に、落ち着いたダークフューチャーなネオングリッドの背景画像を生成してください。',
  ],
  quickAudioLabel: ['Generate voiceover', '生成配音旁白', '產生配音旁白', 'ボイスオーバーを生成'],
  quickAudioPrompt: [
    'Generate a short, upbeat 15-second voiceover celebrating my GitHub year in code and mix it with the soundtrack.',
    '生成一段轻快活泼的 15 秒中文配音旁白，庆祝我的 GitHub 代码年度回顾，并与背景音乐混音。',
    '產生一段輕快活潑的 15 秒繁體中文配音旁白，慶祝我的 GitHub 程式碼年度回顧，並與背景音樂混音。',
    '私の GitHub の1年を祝う明るく軽快な15秒の日本語ボイスオーバーを生成し、サウンドトラックとミックスしてください。',
  ],
  quickVideoLabel: ['Generate motion video', '生成动态背景视频', '產生動態背景影片', '背景モーション動画を生成'],
  quickVideoPrompt: [
    'Generate a subtle abstract glowing data particles background video for the persona scene.',
    '为开发者画像场景生成一段低调抽象的发光数据粒子背景视频。',
    '為開發者畫像場景產生一段低調抽象的發光資料粒子背景影片。',
    'ペルソナシーン用に、控えめで抽象的な光るデータ粒子の背景動画を生成してください。',
  ],
  toolUpdateSettings: ['Update recap settings', '更新回顾设置', '更新回顧設定', 'リキャップ設定を更新'],
  toolEditScenes: ['Edit scenes & transitions', '编辑场景与转场', '編輯場景與轉場', 'シーンとトランジションを編集'],
  toolGenerateImage: ['Generate image', '生成图像', '產生圖像', '画像を生成'],
  toolGenerateAudio: ['Generate audio', '生成音频', '產生音訊', '音声を生成'],
  toolGenerateVideo: ['Generate video', '生成视频', '產生影片', '動画を生成'],
  toolResetRecap: ['Reset recap', '重置回顾', '重設回顧', 'リキャップをリセット'],
  toolReviewFrame: ['Inspect frame {frame}', '检查第 {frame} 帧', '檢查第 {frame} 影格', 'フレーム {frame} を確認'],
  toolDefault: ['Update recap', '更新回顾', '更新回顧', 'リキャップを更新'],
  statusThinking: ['Flowcy is thinking…', 'Flowcy 正在思考…', 'Flowcy 正在思考…', 'Flowcy が考えています…'],
  statusUpdatingSettings: ['Updating recap settings…', '正在更新回顾设置…', '正在更新回顧設定…', 'リキャップ設定を更新中…'],
  statusApplyingEdits: ['Applying scene edits…', '正在应用场景编辑…', '正在套用場景編輯…', 'シーン編集を適用中…'],
  statusGeneratingImage: ['Generating image with Flowcy…', '正在通过 Flowcy 生成图像…', '正在透過 Flowcy 產生圖像…', 'Flowcy で画像を生成中…'],
  statusGeneratingAudio: ['Generating audio with Flowcy…', '正在通过 Flowcy 生成音频…', '正在透過 Flowcy 產生音訊…', 'Flowcy で音声を生成中…'],
  statusGeneratingVideo: ['Generating video with Flowcy…', '正在通过 Flowcy 生成视频…', '正在透過 Flowcy 產生影片…', 'Flowcy で動画を生成中…'],
  summaryReset: ['Reset recap to defaults', '已重置为默认回顾', '已重設為預設回顧', 'デフォルトのリキャップにリセットしました'],
  summaryUpdatedSettings: ['Updated recap settings', '已更新回顾设置', '已更新回顧設定', 'リキャップ設定を更新しました'],
  summarySceneEditsOne: ['Applied {count} scene edit', '已应用 {count} 项场景编辑', '已套用 {count} 項場景編輯', '{count} 件のシーン編集を適用しました'],
  summarySceneEditsMany: ['Applied {count} scene edits', '已应用 {count} 项场景编辑', '已套用 {count} 項場景編輯', '{count} 件のシーン編集を適用しました'],
  summaryGeneratedImage: ['Generated image ({model})', '已生成图像（{model}）', '已產生圖像（{model}）', '画像を生成しました（{model}）'],
  summaryGeneratedAudio: ['Generated audio ({model})', '已生成音频（{model}）', '已產生音訊（{model}）', '音声を生成しました（{model}）'],
  summaryGeneratedVideo: ['Generated video ({model})', '已生成视频（{model}）', '已產生影片（{model}）', '動画を生成しました（{model}）'],
  done: ['Done.', '已完成。', '已完成。', '完了しました。'],

  // Video Scene Names
  sceneOpening: ['Opening', '开场', '開場', 'オープニング'],
  sceneContributions: ['Contributions', '年度贡献', '年度貢獻', 'コントリビューション'],
  sceneCalendar: ['Contribution calendar', '贡献日历', '貢獻日曆', 'カレンダー'],
  sceneActivityOverview: ['Activity overview', '活动概览', '活動概覽', 'アクティビティ概要'],
  sceneLanguages: ['Languages & impact', '语言与影响', '語言與影響', '言語とインパクト'],
  sceneRepositories: ['Repository spotlight', '仓库聚焦', '儲存庫聚焦', '注目リポジトリ'],
  scenePersona: ['Coding persona', '开发者画像', '開發者畫像', 'コーディング傾向'],
  sceneQuarter: ['Quarter {n}', '第 {n} 季度', '第 {n} 季', '第{n}四半期'],
  sceneWeekdayRhythm: ['Weekday rhythm', '星期节奏', '星期節奏', '曜日のリズム'],
  sceneBusiestWeek: ['Busiest calendar week', '最忙自然周', '最忙自然週', '最多の週'],
  sceneBookends: ['First and last contributions', '首尾贡献', '首尾貢獻', '最初と最後の記録'],
  sceneMilestones: ['Contribution milestones', '贡献里程碑', '貢獻里程碑', 'マイルストーン'],
  sceneBusiestDay: ['Busiest day', '最忙一天', '最忙一天', '最多の日'],
  sceneLongestStreak: ['Longest streak', '最长连续', '最長連續', '最長連続'],
  sceneEnding: ['Ending', '片尾', '片尾', 'エンディング'],
  seeYouNextYear: ['See you in {year}.', '{year} 年见。', '{year} 年見。', '{year} 年にまた会いましょう。'],
  closingStats: [
    '{total} contributions  ·  {streak}d streak  ·  {persona}',
    '{total} 次贡献  ·  连续 {streak} 天  ·  {persona}',
    '{total} 次貢獻  ·  連續 {streak} 天  ·  {persona}',
    '{total} 件  ·  最長 {streak} 日連続  ·  {persona}',
  ],
  readyForNextYear: ['Ready for {year}', '迎接 {year}', '迎接 {year}', '{year} 年へ準備万端'],
  sceneHighlights: ['Highlights', '年度亮点', '年度亮點', 'ハイライト'],

  // Video Scene Copy
  contributionsLower: ['contributions', '次贡献', '次貢獻', 'コントリビューション'],
  contributionsInline: ['{count} contributions', '{count} 次贡献', '{count} 次貢獻', '{count} コントリビューション'],
  contributionsCountSuffix: [' contributions', ' 次贡献', ' 次貢獻', ' 件'],
  dailyPace: ['{avg} / active day · {pct}% of the year', '活跃日均 {avg} 次 · 全年 {pct}% 活跃', '活躍日均 {avg} 次 · 全年 {pct}% 活躍', '稼働日平均 {avg} 件 · 年間 {pct}% 稼働'],
  readyNextCommit: ['Ready for your next commit', '准备好迎接下一次提交', '準備好迎接下一次提交', '次のコミットへの準備は万端'],
  yearRange: ['JAN  —  DEC', '1月  —  12月', '1月  —  12月', '1月  —  12月'],
  activeWeeksPill: ['{active} / {total} active weeks', '{active} / {total} 个活跃周', '{active} / {total} 個活躍週', '{active} / {total} 稼働週'],
  activityOverviewTitle: ['Activity overview', '活动概览', '活動概覽', 'アクティビティ概要'],
  catReviews: ['Reviews', '代码评审', '程式碼審查', 'レビュー'],
  catIssues: ['Issues', '议题', '議題', 'Issue'],
  catPullRequests: ['Pull requests', '拉取请求', '拉取請求', 'プルリクエスト'],
  catCommits: ['Commits', '代码提交', '程式碼提交', 'コミット'],
  axisReviews: ['Reviews', '评审', '審查', 'レビュー'],
  axisIssues: ['Issues', '议题', '議題', 'Issue'],
  axisPRs: ['PRs', 'PR', 'PR', 'PR'],
  axisCommits: ['Commits', '提交', '提交', 'コミット'],
  techStackEyebrow: ['TECH STACK  /  {year}', '技术栈  /  {year}', '技術堆疊  /  {year}', '技術スタック  /  {year}'],
  languagesTitle: ['Languages you built in', '常用编程语言', '常用程式語言', '使用した言語'],
  codeFootprintTitle: ['Code footprint', '代码足迹', '程式碼足跡', 'コードの足跡'],
  noLanguagesVideo: [
    'Sign in with GitHub to inspect repository languages.',
    '登录 GitHub 查看仓库编程语言分布。',
    '登入 GitHub 查看儲存庫程式語言分佈。',
    'GitHub にログインして使用言語を確認しましょう。',
  ],
  kpiReposTouched: ['REPOS TOUCHED', '参与仓库', '參與儲存庫', '参加リポジトリ'],
  kpiStarsAcrossRepos: ['STARS ACROSS REPOS', '仓库总星标', '儲存庫總星標', '合計スター数'],
  kpiConsistency: ['CONSISTENCY', '全年活跃率', '全年活躍率', '継続率'],
  publicReposEyebrow: ['PUBLIC REPOSITORIES  /  {year}', '公开仓库  /  {year}', '公開儲存庫  /  {year}', '公開リポジトリ  /  {year}'],
  reposTitle: ['Where you contributed', '核心贡献仓库', '核心貢獻儲存庫', '主な貢献リポジトリ'],
  unspecifiedLanguage: ['Unspecified language', '未指定语言', '未指定語言', '言語未設定'],
  commitDayOne: ['{count} commit day', '{count} 个提交日', '{count} 個提交日', '{count} 日コミット'],
  commitDayMany: ['{count} commit days', '{count} 个提交日', '{count} 個提交日', '{count} 日コミット'],
  unitPRs: ['{count} PRs', '{count} 个 PR', '{count} 個 PR', 'PR {count}'],
  unitIssues: ['{count} issues', '{count} 个议题', '{count} 個議題', 'Issue {count}'],
  unitReviews: ['{count} reviews', '{count} 次评审', '{count} 次審查', 'レビュー {count}'],
  noPublicRepos: [
    'No public repository activity returned for this year.',
    '今年未获取到公开仓库活动。',
    '今年未取得公開儲存庫活動。',
    '今年の公開リポジトリ活動はありませんでした。',
  ],
  rhythmTitle: ['WEEKDAY VS WEEKEND RHYTHM', '工作日与周末节奏', '平日與週末節奏', '平日と週末のリズム'],
  weekdaysShare: ['Weekdays · {pct}%', '工作日 · {pct}%', '平日 · {pct}%', '平日 · {pct}%'],
  weekendsShare: ['Weekends · {pct}%', '周末 · {pct}%', '週末 · {pct}%', '週末 · {pct}%'],
  dailyContributions: ['Daily contributions', '每日贡献', '每日貢獻', '日別コントリビューション'],
  mostActiveWeekday: ['MOST ACTIVE WEEKDAY', '最活跃的星期', '最活躍的星期', '最も活発な曜日'],
  busiestCalendarWeek: ['BUSIEST CALENDAR WEEK', '最忙碌的自然周', '最忙碌的自然週', '最も活発な週'],
  noActiveWeek: ['No active week', '暂无活跃周', '尚無活躍週', '稼働週なし'],
  firstContribution: ['FIRST CONTRIBUTION', '年度首次贡献', '年度首次貢獻', '今年最初のコントリビューション'],
  latestContribution: ['LATEST CONTRIBUTION', '年度最后贡献', '年度最後貢獻', '今年最後のコントリビューション'],
  contributionMilestones: ['CONTRIBUTION MILESTONES', '年度贡献里程碑', '年度貢獻里程碑', 'コントリビューション達成記録'],
  milestonesSubtitle: ['Share of the year’s contributions', '全年累计贡献达成节点', '全年累計貢獻達成節點', '年間コントリビューションの到達時期'],
  noMilestones: ['No milestones this year', '今年暂无里程碑', '今年尚無里程碑', '今年のマイルストーンはありません'],
  busiestDayHeading: ['BUSIEST DAY', '最忙碌的一天', '最忙碌的一天', '最も活発だった日'],
  noActiveDays: ['No active days', '暂无活跃日', '尚無活躍日', '稼働日なし'],
  recordMultiplier: ['{multiplier}× your active-day average', '达到活跃日均值的 {multiplier} 倍', '達到活躍日均值的 {multiplier} 倍', '稼働日平均の {multiplier} 倍'],
  recordPersonalBest: ['Single-day personal best', '单日个人最佳纪录', '單日個人最佳紀錄', '1日の自己ベスト'],
  longestStreakHeading: ['LONGEST STREAK', '最长连续提交', '最長連續提交', '最長連続記録'],
  dayOne: ['{count} day', '{count} 天', '{count} 天', '{count} 日'],
  dayMany: ['{count} days', '{count} 天', '{count} 天', '{count} 日'],
  dayOneSuffix: [' day', ' 天', ' 天', ' 日'],
  dayManySuffix: [' days', ' 天', ' 天', ' 日'],
  startDateLabel: ['Start · {date}', '开始 · {date}', '開始 · {date}', '開始 · {date}'],
  endDateLabel: ['End · {date}', '结束 · {date}', '結束 · {date}', '終了 · {date}'],
  noContributionsThisYear: ['No contributions this year', '今年暂无贡献记录', '今年尚無貢獻紀錄', '今年のコントリビューションなし'],
  legendStreakDay: ['Streak day', '连续日', '連續日', '連続日'],
  legendStartEnd: ['Start / end', '起止日', '起止日', '開始・終了'],
  legendActiveDay: ['Active day', '活跃日', '活躍日', '稼働日'],
  legendPeakMonth: ['Peak month', '峰值月份', '峰值月份', 'ピーク月'],
  activeDayOne: ['{count} active day', '{count} 个活跃日', '{count} 個活躍日', '稼働 {count} 日'],
  activeDayMany: ['{count} active days', '{count} 个活跃日', '{count} 個活躍日', '稼働 {count} 日'],
  mostActiveMonth: ['MOST ACTIVE MONTH', '最活跃月份', '最活躍月份', '最も活発な月'],

  // Persona
  personaBadge: ['Developer persona', '开发者画像', '開發者畫像', '開発者ペルソナ'],
  personaFreshTitle: ['Fresh Canvas', '崭新画布', '嶄新畫布', '真っ白なキャンバス'],
  personaFreshSummary: [
    'A quiet year — ready for your next commit.',
    '安静的一年 —— 准备好开启你的下一次提交。',
    '安靜的一年 —— 準備好開啟你的下一次提交。',
    '静かな1年 — 次のコミットに向けて準備万端。',
  ],
  personaStreakTitle: ['Streak Machine', '连击大师', '連擊大師', '連続コミット職人'],
  personaStreakSummary: [
    'Unstoppable {days}-day run with {pct}% active days all year.',
    '势不可挡的 {days} 天连续提交，全年活跃率达 {pct}%。',
    '勢不可擋的 {days} 天連續提交，全年活躍率達 {pct}%。',
    '驚異の {days} 日連続記録、年間稼働率 {pct}%。',
  ],
  personaWeekendTitle: ['Weekend Warrior', '周末极客', '週末極客', '週末ハッカー'],
  personaWeekendSummary: [
    '{pct}% of your commits landed on weekends across {days} active days.',
    '在 {days} 个活跃日中，有 {pct}% 的贡献发生在周末。',
    '在 {days} 個活躍日中，有 {pct}% 的貢獻發生在週末。',
    '{days} 日の稼働日のうち、{pct}% が週末のコントリビューション。',
  ],
  personaPrTitle: ['PR Powerhouse', '协作核心', '協作核心', 'PR マスター'],
  personaPrSummary: [
    '{pct}% of your activity shipped through PRs & code reviews.',
    '{pct}% 的贡献通过 PR 与代码评审完成。',
    '{pct}% 的貢獻透過 PR 與程式碼審查完成。',
    '活動の {pct}% が PR とコードレビューによる貢献。',
  ],
  personaSteadyTitle: ['Steady Architect', '稳健架构师', '穩健架構師', '堅実なアーキテクト'],
  personaSteadySummaryOne: [
    'Showed up {pct}% of the year across {repos} repository.',
    '全年 {pct}% 的日子保持输出，持续深耕 {repos} 个仓库。',
    '全年 {pct}% 的日子保持輸出，持續深耕 {repos} 個儲存庫。',
    '1年の {pct}% で稼働し、{repos} つのリポジトリを継続開発。',
  ],
  personaSteadySummaryMany: [
    'Showed up {pct}% of the year across {repos} repositories.',
    '全年 {pct}% 的日子保持输出，横跨 {repos} 个仓库。',
    '全年 {pct}% 的日子保持輸出，橫跨 {repos} 個儲存庫。',
    '1年の {pct}% で稼働し、{repos} 個のリポジトリに貢献。',
  ],
  personaBurstTitle: ['Burst Builder', '冲刺建造者', '衝刺建造者', 'スプリント開発者'],
  personaBurstSummary: [
    'High-intensity sprints peaking at {multiplier}× your daily average.',
    '高强度冲刺开发，峰值达到日均值的 {multiplier} 倍。',
    '高強度衝刺開發，峰值達到日均值的 {multiplier} 倍。',
    '集中スプリント型、ピークは1日平均の {multiplier} 倍。',
  ],
  personaCraftTitle: ['Craftsperson', '匠心开发者', '匠心開發者', 'クラフトマン'],
  personaCraftSummary: [
    '{total} contributions delivered with deliberate pace.',
    '以从容稳健的节奏交付了 {total} 次贡献。',
    '以從容穩健的節奏交付了 {total} 次貢獻。',
    '着実なペースで {total} 件のコントリビューションを達成。',
  ],

  // Momentum
  momentumBalanced: ['Balanced pace all year', '全年节奏均衡', '全年節奏均衡', '年間を通じてバランスの良いペース'],
  momentumH2: ['H2 Momentum · +{delta}% stronger second half', '下半年发力 · 较上半年增长 {delta}%', '下半年發力 · 較上半年成長 {delta}%', '後半加速 · 下半期は +{delta}%'],
  momentumH1: ['Fast Start · {pct}% shipped in H1', '开局迅猛 · 上半年完成 {pct}%', '開局迅猛 · 上半年完成 {pct}%', 'スタートダッシュ · 上半期に {pct}%'],
  momentumSteady: ['Steady Pace · {h1} H1 vs {h2} H2', '稳定输出 · 上半年 {h1} vs 下半年 {h2}', '穩定輸出 · 上半年 {h1} vs 下半年 {h2}', '安定ペース · 上半期 {h1} / 下半期 {h2}'],
  momentumLate: ['Late Surge · Strong finish in H2', '后程发力 · 下半年强势收官', '後程發力 · 下半年強勢收官', '後半スパート · 下半期に力強く追い上げ'],
  momentumStrongStart: ['Strong Start · Active first half', '强劲开局 · 上半年表现活跃', '強勁開局 · 上半年表現活躍', '好スタート · 上半期に活発に開発'],
};

const monthFormatters = new Map();
const shortMonthFormatters = new Map();
const shortDateFormatters = new Map();
const weekdayLongFormatters = new Map();
const weekdayShortFormatters = new Map();

export function normalizeRecapLocale(locale) {
  return locales.includes(locale) ? locale : defaultLocale;
}

export function resolveVideoLocale(pageLocale, selectedLanguage) {
  if (selectedLanguage && selectedLanguage !== 'auto' && locales.includes(selectedLanguage)) {
    return selectedLanguage;
  }
  return normalizeRecapLocale(pageLocale);
}

export const recapMessages = locale => selectMessages(normalizeRecapLocale(locale), recap);

export const defaultOpeningTitles = new Set(recap.defaultOpeningTitle);

export function formatRecapNumber(value, locale = defaultLocale) {
  return Number(value ?? 0).toLocaleString(normalizeRecapLocale(locale));
}

export function formatRecapMonthLong(year, monthIndex, locale = defaultLocale) {
  const tag = normalizeRecapLocale(locale);
  let fmt = monthFormatters.get(tag);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(tag, {month:'long', timeZone:'UTC'});
    monthFormatters.set(tag, fmt);
  }
  return fmt.format(Date.UTC(year, monthIndex, 1));
}

export function formatRecapMonthShort(monthIndex, locale = defaultLocale) {
  const tag = normalizeRecapLocale(locale);
  let fmt = shortMonthFormatters.get(tag);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(tag, {month:'short', timeZone:'UTC'});
    shortMonthFormatters.set(tag, fmt);
  }
  return fmt.format(Date.UTC(2024, monthIndex, 1));
}

export function formatRecapShortDate(date, locale = defaultLocale) {
  const tag = normalizeRecapLocale(locale);
  let fmt = shortDateFormatters.get(tag);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(tag, {month:'short', day:'numeric', timeZone:'UTC'});
    shortDateFormatters.set(tag, fmt);
  }
  return fmt.format(new Date(date));
}

export function formatRecapWeekdayLong(weekdayIndex, locale = defaultLocale) {
  const tag = normalizeRecapLocale(locale);
  let fmt = weekdayLongFormatters.get(tag);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(tag, {weekday:'long', timeZone:'UTC'});
    weekdayLongFormatters.set(tag, fmt);
  }
  // 2023-01-01 was a Sunday (index 0).
  return fmt.format(Date.UTC(2023, 0, 1 + weekdayIndex));
}

export function formatRecapWeekdayShort(weekdayIndex, locale = defaultLocale) {
  const tag = normalizeRecapLocale(locale);
  let fmt = weekdayShortFormatters.get(tag);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(tag, {weekday:'short', timeZone:'UTC'});
    weekdayShortFormatters.set(tag, fmt);
  }
  return fmt.format(Date.UTC(2023, 0, 1 + weekdayIndex));
}
