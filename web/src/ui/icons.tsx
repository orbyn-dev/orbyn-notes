import {
  Bold as BoldIcon,
  BookOpen as BookOpenIcon,
  Bookmark as BookmarkIcon,
  CalendarDays as CalendarDaysIcon,
  Check as CheckIcon,
  ChevronDown as ChevronDownIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Clock3 as Clock3Icon,
  Code as CodeIcon,
  Copy as CopyIcon,
  Download as DownloadIcon,
  Ellipsis as EllipsisIcon,
  Eye as EyeIcon,
  FileCode as FileCodeIcon,
  FileText as FileTextIcon,
  GalleryVerticalEnd as GalleryVerticalEndIcon,
  Globe as GlobeIcon,
  GraduationCap as GraduationCapIcon,
  Hash as HashIcon,
  Italic as ItalicIcon,
  Laptop as LaptopIcon,
  Layers as LayersIcon,
  LayoutGrid as LayoutGridIcon,
  Link2 as Link2Icon,
  List as ListIcon,
  ListOrdered as ListOrderedIcon,
  ListTodo as ListTodoIcon,
  LockKeyhole as LockKeyholeIcon,
  LogOut as LogOutIcon,
  Menu as MenuIcon,
  Minus as MinusIcon,
  NotebookText as NotebookTextIcon,
  PanelLeft as PanelLeftIcon,
  Paperclip as PaperclipIcon,
  Pencil as PencilIcon,
  Pin as PinIcon,
  Plug as PlugIcon,
  Plus as PlusIcon,
  Quote as QuoteIcon,
  Redo2 as Redo2Icon,
  RefreshCw as RefreshCwIcon,
  Search as SearchIcon,
  Settings as SettingsIcon,
  Share2 as Share2Icon,
  Square as SquareIcon,
  SquareCheck as SquareCheckIcon,
  Strikethrough as StrikethroughIcon,
  Sun as SunIcon,
  Tags as TagsIcon,
  Trash2 as Trash2Icon,
  Type as TypeIcon,
  Undo2 as Undo2Icon,
  User as UserIcon,
  Users as UsersIcon,
  X as XIcon,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

// Keep Notes' semantic names and decorative accessibility defaults across the UI.
function icon(name: string, Glyph: LucideIcon) {
  return function NotesIcon({ size = 15, style, ...props }: LucideProps) {
    return (
      <Glyph
        aria-hidden="true"
        focusable="false"
        {...props}
        data-icon={name}
        size={size}
        style={{ flexShrink: 0, ...style }}
      />
    );
  };
}

export const Settings = icon("gear", SettingsIcon);
export const Type = icon("text", TypeIcon);
export const BookOpen = icon("book", BookOpenIcon);
export const CheckSquare = icon("check", SquareCheckIcon);
export const Globe = icon("globe", GlobeIcon);
export const Hash = icon("hash", HashIcon);
export const Users = icon("users", UsersIcon);
export const PanelLeft = icon("sidebar", PanelLeftIcon);
export const Copy = icon("copy", CopyIcon);
export const X = icon("x", XIcon);
export const ChevronLeft = icon("left", ChevronLeftIcon);
export const ChevronRight = icon("right", ChevronRightIcon);
export const ChevronDown = icon("down", ChevronDownIcon);
export const Pin = icon("pin", PinIcon);
export const Paperclip = icon("clip", PaperclipIcon);
export const Search = icon("search", SearchIcon);
export const Link2 = icon("link", Link2Icon);
export const Download = icon("download", DownloadIcon);
export const RefreshCw = icon("refresh", RefreshCwIcon);
export const Plug = icon("plug", PlugIcon);
export const FileText = icon("doc", FileTextIcon);
export const Plus = icon("plus", PlusIcon);
export const Pencil = icon("edit", PencilIcon);
export const Layers = icon("layers", LayersIcon);
export const Sun = icon("sun", SunIcon);
export const Trash2 = icon("trash", Trash2Icon);
export const Check = icon("check2", CheckIcon);
export const Cards = icon("cards", GalleryVerticalEndIcon);
export const CalendarDays = icon("cal", CalendarDaysIcon);
export const Menu = icon("sidebar", MenuIcon);
export const Note = icon("note", NotebookTextIcon);
export const LogOut = icon("log-out", LogOutIcon);
export const Minus = icon("minus", MinusIcon);
export const Square = icon("square", SquareIcon);
export const RestoreWindow = icon("restore-window", CopyIcon);
export const Tags = icon("tags", TagsIcon);
export const Bold = icon("bold", BoldIcon);
export const Italic = icon("italic", ItalicIcon);
export const Strikethrough = icon("strikethrough", StrikethroughIcon);
export const Code = icon("code", CodeIcon);
export const List = icon("list", ListIcon);
export const ListOrdered = icon("list-ordered", ListOrderedIcon);
export const ListTodo = icon("list-todo", ListTodoIcon);
export const Quote = icon("quote", QuoteIcon);
export const Undo2 = icon("undo2", Undo2Icon);
export const Redo2 = icon("redo2", Redo2Icon);
export const MoreHorizontal = icon("more-horizontal", EllipsisIcon);
export const Eye = icon("eye", EyeIcon);
export const FileCode = icon("file-code", FileCodeIcon);
export const Clock3 = icon("clock-3", Clock3Icon);
export const LockKeyhole = icon("lock-keyhole", LockKeyholeIcon);
export const Share2 = icon("share-2", Share2Icon);
export const GraduationCap = icon("graduation-cap", GraduationCapIcon);
export const Bookmark = icon("bookmark", BookmarkIcon);
export const Laptop = icon("laptop", LaptopIcon);
export const User = icon("user", UserIcon);
export const LayoutGrid = icon("layout-grid", LayoutGridIcon);
export const ArrowLeft = ChevronLeft;
export const Link = Link2;
