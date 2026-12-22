// ธีมหน้าตาของทั้งระบบตามงาน (สี ลายพื้นหลัง ของลอยประดับ และกรอบภาพเริ่มต้น)
import { FESTIVE_THEMES, THEMES, type Pattern, type Theme } from "./themes";

export type UiTheme = {
  id: string;
  name: string;
  /** สีพื้นหน้า / ตัวหนังสือบนพื้นหน้า */
  page: string;
  on: string;
  /** ตัวหนังสือบนการ์ดขาว + ปุ่มเข้ม */
  ink: string;
  tint: string;
  leaf: string;
  main: string;
  sun: string;
  pattern: Pattern;
  patternColor: string;
  patternOpacity: number;
  /** สติ๊กเกอร์ประดับ: สองชิ้นแรกขนาบชื่องาน ทั้งหมดลอยอยู่หลังหน้าจอ */
  stickers: string[];
  /** ลอยขึ้น (โคม ลูกโป่ง) แทนการร่วงลง */
  rise?: boolean;
  lights?: boolean;
  frame: string;
};

export const UI_THEMES: UiTheme[] = [
  { id: "mint", name: "สตูดิโอมิ้นท์", page: "#d5efe2", on: "#14302a", ink: "#14302a", tint: "#e8f6ef", leaf: "#9fd6bd", main: "#ec2f66", sun: "#ffcf33", pattern: "dots", patternColor: "#ffffff", patternOpacity: 0.35, stickers: ["sparkle", "heart", "star"], frame: "studio" },
  { id: "xmas", name: "คริสต์มาส", page: "#a5142b", on: "#ffffff", ink: "#0f3b2a", tint: "#f0f5ef", leaf: "#b4d6c2", main: "#14734a", sun: "#ffdf8c", pattern: "snow", patternColor: "#ffffff", patternOpacity: 0.16, stickers: ["santa", "tree", "snowman", "gift", "cane", "bell"], lights: true, frame: "xmas-red" },
  { id: "newyear", name: "ปีใหม่", page: "#0b1a3d", on: "#ffffff", ink: "#0b1a3d", tint: "#eef1fa", leaf: "#c5cfe8", main: "#9c6c05", sun: "#f7d77a", pattern: "fireworks", patternColor: "#f0c95a", patternOpacity: 0.3, stickers: ["popper", "sparkle", "star", "party"], lights: true, frame: "newyear" },
  { id: "children", name: "วันเด็ก", page: "#ffe27a", on: "#4a2c10", ink: "#4a2c10", tint: "#fff6d8", leaf: "#ffd04a", main: "#2566cf", sun: "#ffcf33", pattern: "confetti", patternColor: "#ffffff", patternOpacity: 0.3, stickers: ["balloon", "rainbow", "star", "balloon"], rise: true, frame: "party" },
  { id: "valentine", name: "วาเลนไทน์", page: "#ffd6e0", on: "#5a1029", ink: "#5a1029", tint: "#fff0f4", leaf: "#ffb1c4", main: "#d81f45", sun: "#ffe0a3", pattern: "hearts", patternColor: "#ffffff", patternOpacity: 0.55, stickers: ["heart", "bow", "flower"], rise: true, frame: "cherry" },
  { id: "graduation", name: "ปัจฉิมนิเทศ", page: "#dccff7", on: "#37206b", ink: "#37206b", tint: "#f3eefd", leaf: "#c0abee", main: "#6a44b5", sun: "#ffd84d", pattern: "stars", patternColor: "#ffffff", patternOpacity: 0.55, stickers: ["grad", "flower", "star"], frame: "school" },
  { id: "songkran", name: "สงกรานต์", page: "#8fdcf5", on: "#0b3b5c", ink: "#0b3b5c", tint: "#e6f8fe", leaf: "#a9e0f3", main: "#d6461a", sun: "#ffcf33", pattern: "clouds", patternColor: "#ffffff", patternOpacity: 0.5, stickers: ["drop", "shades", "flower", "drop"], frame: "sky" },
  { id: "sports", name: "กีฬาสี", page: "#1b6f46", on: "#ffffff", ink: "#0f3b27", tint: "#eaf5ee", leaf: "#a9d9bf", main: "#cf3f1c", sun: "#ffcf33", pattern: "stripes", patternColor: "#ffffff", patternOpacity: 0.08, stickers: ["medal", "bolt", "star"], frame: "checker" },
  { id: "loykrathong", name: "ลอยกระทง", page: "#2b1d52", on: "#ffffff", ink: "#2b1d52", tint: "#f2eefb", leaf: "#cbbdea", main: "#b9540b", sun: "#ffc861", pattern: "stars", patternColor: "#ffe9a8", patternOpacity: 0.25, stickers: ["krathong", "lantern", "sparkle", "lantern"], rise: true, frame: "lilac" },
];

export const uiThemeById = (id: string | null | undefined) => UI_THEMES.find((t) => t.id === id);
export const defaultFrame = (t: UiTheme): Theme => [...FESTIVE_THEMES, ...THEMES].find((f) => f.id === t.frame) ?? THEMES[0];
