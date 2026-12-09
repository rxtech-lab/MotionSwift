import {selectMessages} from './select.mjs';

const site = {
  options: ['More options', '更多选项', '更多選項', 'その他のオプション'],
  language: ['Language', '语言', '語言', '言語'],
  primary: ['Primary', '主导航', '主導覽', 'メインナビゲーション'],
  home: ['MotionSwift home', 'MotionSwift 首页', 'MotionSwift 首頁', 'MotionSwift ホーム'],
  benchmarks: ['Benchmarks', '性能基准', '效能基準', 'ベンチマーク'],
  install: ['Install', '安装', '安裝', 'インストール'],
  examples: ['Examples', '示例', '範例', 'サンプル'],
  studio: ['Open in Studio', '在 Studio 中打开', '在 Studio 中開啟', 'Studio で開く'],
  openStudio: ['Open Studio', '打开 Studio', '開啟 Studio', 'Studio を開く'],
  videoStudio: ['Open Video Studio', '打开视频 Studio', '開啟影片 Studio', '動画 Studio を開く'],
  appStudio: ['Open App Studio', '打开应用 Studio', '開啟應用 Studio', 'アプリ Studio を開く'],
  showMore: ['Show more', '查看更多', '查看更多', 'もっと見る'],
  editVideo: ['Edit video', '编辑视频', '編輯影片', '動画を編集'],
  previewVideo: ['Preview', '预览', '預覽', 'プレビュー'],
  runApp: ['Run app', '运行应用', '執行應用', 'アプリを実行'],
  apps: ['Interactive apps', '交互应用', '互動應用', 'インタラクティブアプリ'],
  light: ['Light mode', '浅色模式', '淺色模式', 'ライトモード'],
  dark: ['Dark mode', '深色模式', '深色模式', 'ダークモード'],
  switchLight: ['Switch to light mode', '切换到浅色模式', '切換至淺色模式', 'ライトモードに切り替え'],
  switchDark: ['Switch to dark mode', '切换到深色模式', '切換至深色模式', 'ダークモードに切り替え'],
  licenses: ['Source credits and licenses', '来源与许可证', '來源與授權條款', '出典とライセンス'],
  editExample: ['Edit {title} in Studio', '在 Studio 中编辑 {title}', '在 Studio 中編輯 {title}', '{title} を Studio で編集'],
};

export const siteMessages = locale => selectMessages(locale, site);
