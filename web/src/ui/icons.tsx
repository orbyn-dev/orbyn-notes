import {
  Bold as BoldGlyph,
  BookOpen as BookOpenGlyph,
  Bookmark as BookmarkGlyph,
  CalendarDays as CalendarDaysGlyph,
  Check as CheckGlyph,
  ChevronDown as ChevronDownGlyph,
  ChevronLeft as ChevronLeftGlyph,
  ChevronRight as ChevronRightGlyph,
  Clock3 as Clock3Glyph,
  CloudOff as CloudOffGlyph,
  Code as CodeGlyph,
  Copy as CopyGlyph,
  Download as DownloadGlyph,
  Ellipsis as EllipsisGlyph,
  Eye as EyeGlyph,
  FileCode as FileCodeGlyph,
  FileText as FileTextGlyph,
  GalleryVerticalEnd as GalleryVerticalEndGlyph,
  Globe as GlobeGlyph,
  GraduationCap as GraduationCapGlyph,
  Hash as HashGlyph,
  Italic as ItalicGlyph,
  Laptop as LaptopGlyph,
  Layers as LayersGlyph,
  LayoutGrid as LayoutGridGlyph,
  Link as LinkGlyph,
  List as ListGlyph,
  ListOrdered as ListOrderedGlyph,
  ListTodo as ListTodoGlyph,
  LockKeyhole as LockKeyholeGlyph,
  LogOut as LogOutGlyph,
  Maximize as MaximizeGlyph,
  Minus as MinusGlyph,
  PanelLeft as PanelLeftGlyph,
  Paperclip as PaperclipGlyph,
  Pencil as PencilGlyph,
  Pin as PinGlyph,
  Plug as PlugGlyph,
  Plus as PlusGlyph,
  Quote as QuoteGlyph,
  Redo2 as Redo2Glyph,
  RefreshCw as RefreshCwGlyph,
  Search as SearchGlyph,
  Share2 as Share2Glyph,
  SlidersHorizontal as SlidersHorizontalGlyph,
  Square as SquareGlyph,
  SquareCheck as SquareCheckGlyph,
  Strikethrough as StrikethroughGlyph,
  Sun as SunGlyph,
  Tags as TagsGlyph,
  Trash2 as Trash2Glyph,
  TriangleAlert as TriangleAlertGlyph,
  Type as TypeGlyph,
  Undo2 as Undo2Glyph,
  User as UserGlyph,
  Users as UsersGlyph,
  Waypoints as WaypointsGlyph,
  X as XGlyph,
  type LucideIcon,
} from "lucide-react";
import { __iconData as fileTextData } from "lucide-react/icons/file-text";
import type { SVGProps } from "react";

type IconProps = Omit<
  SVGProps<SVGSVGElement>,
  "children" | "strokeWidth" | "fill" | "stroke" | "width" | "height"
> & { size?: number };

// Lucide drawings (ISC; see public/third-party-notices.txt) under Notes' own names.
// Stroke is set after the caller's props and style so every icon keeps one line weight.
function icon(name: string, Glyph: LucideIcon) {
  return function OrbynIcon({ size = 15, ...props }: IconProps) {
    return (
      <Glyph
        aria-hidden="true"
        focusable="false"
        {...props}
        data-icon={name}
        style={{ flexShrink: 0, ...props.style, strokeWidth: 1.5 }}
        size={size}
        strokeWidth={1.5}
      />
    );
  };
}

export const Settings = icon("gear", SlidersHorizontalGlyph);
export const Type = icon("text", TypeGlyph);
export const BookOpen = icon("book", BookOpenGlyph);
export const CheckSquare = icon("check", SquareCheckGlyph);
export const Globe = icon("globe", GlobeGlyph);
export const Hash = icon("hash", HashGlyph);
export const Users = icon("users", UsersGlyph);
export const PanelLeft = icon("sidebar", PanelLeftGlyph);
export const Copy = icon("copy", CopyGlyph);
export const X = icon("x", XGlyph);
export const ChevronLeft = icon("left", ChevronLeftGlyph);
export const ChevronRight = icon("right", ChevronRightGlyph);
export const ChevronDown = icon("down", ChevronDownGlyph);
export const Pin = icon("pin", PinGlyph);
export const Paperclip = icon("clip", PaperclipGlyph);
export const Search = icon("search", SearchGlyph);
export const Link2 = icon("link", LinkGlyph);
export const Download = icon("download", DownloadGlyph);
export const RefreshCw = icon("refresh", RefreshCwGlyph);
export const Plug = icon("plug", PlugGlyph);
export const FileText = icon("doc", FileTextGlyph);
export const Plus = icon("plus", PlusGlyph);
export const Pencil = icon("edit", PencilGlyph);
export const Layers = icon("layers", LayersGlyph);
export const Sun = icon("sun", SunGlyph);
export const Trash2 = icon("trash", Trash2Glyph);
export const Check = icon("check2", CheckGlyph);
export const Cards = icon("cards", GalleryVerticalEndGlyph);
export const ArrowLeft = ChevronLeft;
export const CalendarDays = icon("cal", CalendarDaysGlyph);
export const Menu = icon("sidebar", PanelLeftGlyph);
export const Note = icon("note", FileTextGlyph);
export const LogOut = icon("log-out", LogOutGlyph);
export const Minus = icon("minus", MinusGlyph);
export const Square = icon("square", SquareGlyph);
export const RestoreWindow = icon("restore-window", CopyGlyph);
export const Tags = icon("tags", TagsGlyph);
export const Bold = icon("bold", BoldGlyph);
export const Italic = icon("italic", ItalicGlyph);
export const Strikethrough = icon("strikethrough", StrikethroughGlyph);
export const Code = icon("code", CodeGlyph);
export const List = icon("list", ListGlyph);
export const ListOrdered = icon("list-ordered", ListOrderedGlyph);
export const ListTodo = icon("list-todo", ListTodoGlyph);
export const Quote = icon("quote", QuoteGlyph);
export const Link = Link2;
export const Undo2 = icon("undo2", Undo2Glyph);
export const Redo2 = icon("redo2", Redo2Glyph);
export const MoreHorizontal = icon("more-horizontal", EllipsisGlyph);
export const Eye = icon("eye", EyeGlyph);
export const FileCode = icon("file-code", FileCodeGlyph);
export const Clock3 = icon("clock-3", Clock3Glyph);
export const LockKeyhole = icon("lock-keyhole", LockKeyholeGlyph);
export const Share2 = icon("share-2", Share2Glyph);
export const GraduationCap = icon("graduation-cap", GraduationCapGlyph);
export const Bookmark = icon("bookmark", BookmarkGlyph);
export const Laptop = icon("laptop", LaptopGlyph);
export const User = icon("user", UserGlyph);
export const LayoutGrid = icon("layout-grid", LayoutGridGlyph);
export const Graph = icon("graph", WaypointsGlyph);
export const Alert = icon("alert", TriangleAlertGlyph);
export const FitGraph = icon("fit-graph", MaximizeGlyph);
export const CloudOff = icon("cloud-off", CloudOffGlyph);

// ProseMirror builds the note-link chip without React. CSS sets its size.
export function createNoteIconElement(): SVGSVGElement {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  for (const [name, value] of Object.entries({
    class: "lucide",
    "data-icon": "doc",
    viewBox: "0 0 24 24",
    "aria-hidden": "true",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.5",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  }))
    svg.setAttribute(name, value);
  for (const [tag, { key: _key, ...attributes }] of fileTextData.node) {
    const shape = document.createElementNS(namespace, tag);
    for (const [name, value] of Object.entries(attributes))
      shape.setAttribute(name, value);
    svg.append(shape);
  }
  return svg;
}
