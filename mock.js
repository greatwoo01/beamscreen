/* ============================================================
   mock.js — 演示数据与本地模拟
   仅用于 prototype：不发起任何真实网络请求。
   ============================================================ */

window.MOCK = {
  rooms: ["BEAM-4821", "BEAM-7350", "BEAM-1184", "BEAM-9042", "BEAM-6613"],

  participants: [
    {
      id: "u-self",
      name: "我",
      realName: "林小满",
      initial: "林",
      color: "linear-gradient(140deg,#4C8DFF,#7C5CFF)",
      role: "host",
      muted: false,
      camera: true,
      sharing: true,
      isSelf: true
    },
    {
      id: "u-chen",
      name: "陈一鸣",
      initial: "陈",
      color: "linear-gradient(140deg,#3DD6B5,#2AA88C)",
      role: "guest",
      muted: false,
      camera: false,
      sharing: false
    },
    {
      id: "u-sofia",
      name: "Sofia Reyes",
      initial: "S",
      color: "linear-gradient(140deg,#F2A65A,#E0713C)",
      role: "guest",
      muted: true,
      camera: false,
      sharing: false
    }
  ],

  messages: [
    { from: "system", text: "你加入了房间 · BEAM-4821" },
    { from: "u-chen", text: "小满，能帮我看下 Aurora 这个数据看板吗？转化率这两天掉得有点快。", time: "14:02" },
    { from: "u-self", text: "没问题，我已经在共享屏幕了，你先看左上角的趋势图。", time: "14:03" },
    { from: "u-sofia", text: "我这边画面很清晰，延迟大概 30ms，局域网确实稳。", time: "14:03" },
    { from: "u-chen", text: "看到了，付费推广的转化只有 2.1%，是不是落地页的问题？", time: "14:04" }
  ],

  botReplies: [
    "收到，我这边同步看到了。",
    "明白，我再核对一下数据来源。",
    "这个思路可以，先按你说的调整。",
    "画面没问题，你继续。",
    "好的，我记录一下这个问题。"
  ],

  replyPool: [
    { from: "u-chen", text: "好的，那我们先把落地页的加载速度优化一下。" },
    { from: "u-sofia", text: "我补充一下，社交媒体渠道的转化也在下滑。" },
    { from: "u-chen", text: "明白，我稍后把细分的报表发到群里。" },
    { from: "u-sofia", text: "屏幕共享再放大一点点就更清楚了。" }
  ],

  /* 实时码率曲线（0-1 归一化采样点） */
  sparkSamples: [0.52, 0.58, 0.55, 0.63, 0.6, 0.68, 0.65, 0.72, 0.7, 0.76, 0.73, 0.8, 0.77, 0.83, 0.8, 0.86, 0.82, 0.88, 0.85, 0.9]
};
