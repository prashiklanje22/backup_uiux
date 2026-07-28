import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Editor from '@monaco-editor/react'
import * as Babel from '@babel/standalone'
import * as ReactDOM from 'react-dom/client'
import { customPageApi } from '../../core/api/customPageApi'
import client from '../../core/api/client'
import * as LucideAll from 'lucide-react'
import * as Recharts from 'recharts'
import { toast } from 'sonner'
import {
  ArrowLeft, Save, Play, CheckCircle2, XCircle,
  Loader2, Eye, EyeOff, Settings, Bot, Send, X, Trash2,
} from 'lucide-react'

// ─── Monaco type definitions (IntelliSense for React, platform APIs, packages) ─

const PLATFORM_TYPES = `
declare function useState<S>(init: S | (() => S)): [S, (v: S | ((p: S) => S)) => void];
declare function useEffect(fn: () => void | (() => void), deps?: any[]): void;
declare function useRef<T = any>(init?: T): { current: T };
declare function useMemo<T>(fn: () => T, deps: any[]): T;
declare function useCallback<T extends (...a: any[]) => any>(fn: T, deps: any[]): T;
declare function useContext<T>(ctx: any): T;
declare function useReducer<S, A>(r: (s: S, a: A) => S, init: S): [S, (a: A) => void];
declare function useId(): string;

declare const client: {
  get<T = any>(url: string, config?: any): Promise<{ data: T }>;
  post<T = any>(url: string, data?: any, config?: any): Promise<{ data: T }>;
  put<T = any>(url: string, data?: any, config?: any): Promise<{ data: T }>;
  patch<T = any>(url: string, data?: any, config?: any): Promise<{ data: T }>;
  delete(url: string, config?: any): Promise<any>;
};
`

const MODULE_TYPES = `
declare module 'react' {
  export { useState, useEffect, useRef, useMemo, useCallback, useContext, useReducer, useId };
  export type ReactNode = any;
  export type FC<P = {}> = (props: P & { children?: any }) => any;
  export function memo<P>(c: any): any;
  export function createContext<T>(v: T): { Provider: any; Consumer: any };
  export function forwardRef<T, P>(r: (p: P, ref: any) => any): any;
  export function Fragment(p: { children?: any }): any;
  export function lazy(factory: () => Promise<{ default: any }>): any;
  export function Suspense(p: { fallback?: any; children?: any }): any;
  export function cloneElement(el: any, props?: any, ...children: any[]): any;
  export function isValidElement(obj: any): boolean;
  export const Children: any;
  const React: {
    createElement: any; Fragment: any; StrictMode: any; Children: any;
    useState: typeof useState; useEffect: typeof useEffect; useRef: typeof useRef;
    useMemo: typeof useMemo; useCallback: typeof useCallback; useContext: typeof useContext;
    memo: typeof memo; createContext: typeof createContext; forwardRef: typeof forwardRef;
    lazy: typeof lazy; Suspense: typeof Suspense;
  };
  export default React;
}

declare module 'lucide-react' {
  type IconProps = { size?: number; color?: string; strokeWidth?: number; className?: string; style?: any; onClick?: any; title?: string; [k: string]: any };
  type Icon = (props: IconProps) => any;
  export const Plus: Icon; export const Minus: Icon; export const X: Icon;
  export const Check: Icon; export const Search: Icon; export const Save: Icon;
  export const Edit: Icon; export const Edit2: Icon; export const Edit3: Icon;
  export const Trash: Icon; export const Trash2: Icon; export const Eye: Icon;
  export const EyeOff: Icon; export const Settings: Icon; export const Settings2: Icon;
  export const User: Icon; export const Users: Icon; export const UserPlus: Icon;
  export const UserMinus: Icon; export const UserCheck: Icon; export const UserX: Icon;
  export const Bell: Icon; export const BellOff: Icon; export const BellRing: Icon;
  export const Mail: Icon; export const MailOpen: Icon; export const Inbox: Icon;
  export const Phone: Icon; export const PhoneCall: Icon;
  export const Calendar: Icon; export const CalendarDays: Icon; export const CalendarCheck: Icon;
  export const Clock: Icon; export const Timer: Icon; export const AlarmClock: Icon;
  export const Home: Icon; export const Building: Icon; export const Building2: Icon;
  export const FileText: Icon; export const File: Icon; export const FilePlus: Icon;
  export const FileMinus: Icon; export const FileX: Icon; export const FileCheck: Icon;
  export const FileCode: Icon; export const FileCode2: Icon;
  export const Folder: Icon; export const FolderOpen: Icon; export const FolderPlus: Icon;
  export const Upload: Icon; export const Download: Icon; export const Share: Icon;
  export const Share2: Icon; export const Link: Icon; export const Link2: Icon;
  export const ExternalLink: Icon; export const Copy: Icon; export const Clipboard: Icon;
  export const Info: Icon; export const AlertCircle: Icon; export const AlertTriangle: Icon;
  export const AlertOctagon: Icon; export const HelpCircle: Icon;
  export const CheckCircle: Icon; export const CheckCircle2: Icon;
  export const XCircle: Icon; export const MinusCircle: Icon; export const PlusCircle: Icon;
  export const ChevronDown: Icon; export const ChevronUp: Icon;
  export const ChevronRight: Icon; export const ChevronLeft: Icon;
  export const ChevronsDown: Icon; export const ChevronsUp: Icon;
  export const ChevronsRight: Icon; export const ChevronsLeft: Icon;
  export const ArrowLeft: Icon; export const ArrowRight: Icon;
  export const ArrowUp: Icon; export const ArrowDown: Icon;
  export const ArrowUpRight: Icon; export const ArrowDownRight: Icon;
  export const Loader: Icon; export const Loader2: Icon;
  export const RefreshCw: Icon; export const RotateCw: Icon; export const RotateCcw: Icon;
  export const Star: Icon; export const StarHalf: Icon;
  export const Heart: Icon; export const Bookmark: Icon; export const BookmarkPlus: Icon;
  export const Filter: Icon; export const SortAsc: Icon; export const SortDesc: Icon;
  export const MoreVertical: Icon; export const MoreHorizontal: Icon;
  export const Menu: Icon; export const AlignLeft: Icon; export const AlignCenter: Icon;
  export const AlignRight: Icon; export const AlignJustify: Icon;
  export const Grid: Icon; export const Grid3x3: Icon; export const LayoutDashboard: Icon;
  export const LayoutGrid: Icon; export const Columns: Icon; export const Rows: Icon;
  export const Table: Icon; export const Table2: Icon;
  export const BarChart: Icon; export const BarChart2: Icon; export const BarChart3: Icon;
  export const BarChart4: Icon; export const LineChart: Icon; export const PieChart: Icon;
  export const TrendingUp: Icon; export const TrendingDown: Icon; export const Activity: Icon;
  export const Database: Icon; export const Server: Icon; export const HardDrive: Icon;
  export const Cpu: Icon; export const Monitor: Icon; export const Laptop: Icon;
  export const Tablet: Icon; export const Smartphone: Icon;
  export const Code: Icon; export const Code2: Icon; export const Terminal: Icon;
  export const Globe: Icon; export const Wifi: Icon; export const WifiOff: Icon;
  export const Map: Icon; export const MapPin: Icon; export const Navigation: Icon;
  export const DollarSign: Icon; export const CreditCard: Icon; export const Wallet: Icon;
  export const Receipt: Icon; export const ShoppingCart: Icon; export const Package: Icon;
  export const Briefcase: Icon; export const Tag: Icon; export const Tags: Icon;
  export const Percent: Icon; export const Hash: Icon; export const AtSign: Icon;
  export const Lock: Icon; export const Unlock: Icon; export const Key: Icon;
  export const KeyRound: Icon; export const Shield: Icon; export const ShieldCheck: Icon;
  export const ShieldAlert: Icon; export const ShieldX: Icon;
  export const Layers: Icon; export const Box: Icon; export const Boxes: Icon;
  export const Sparkles: Icon; export const Wand: Icon; export const Wand2: Icon;
  export const Bot: Icon; export const Brain: Icon; export const Lightbulb: Icon;
  export const Send: Icon; export const MessageSquare: Icon; export const MessageCircle: Icon;
  export const LogOut: Icon; export const LogIn: Icon;
  export const Play: Icon; export const Pause: Icon; export const Square: Icon;
  export const SkipForward: Icon; export const SkipBack: Icon;
  export const Zap: Icon; export const Flame: Icon; export const Target: Icon;
  export const Award: Icon; export const Gift: Icon; export const Trophy: Icon;
  export const Power: Icon; export const Plug: Icon;
  export const Wrench: Icon; export const Tool: Icon; export const Hammer: Icon;
  export const Scissors: Icon; export const Paperclip: Icon;
  export const Image: Icon; export const Camera: Icon; export const Video: Icon;
  export const Film: Icon; export const Music: Icon; export const Volume2: Icon;
  export const VolumeX: Icon; export const Mic: Icon; export const MicOff: Icon;
  export const Headphones: Icon;
}

declare module 'recharts' {
  type AnyProps = Record<string, any>;
  export const BarChart: (p: AnyProps) => any;
  export const LineChart: (p: AnyProps) => any;
  export const AreaChart: (p: AnyProps) => any;
  export const PieChart: (p: AnyProps) => any;
  export const RadarChart: (p: AnyProps) => any;
  export const ScatterChart: (p: AnyProps) => any;
  export const ComposedChart: (p: AnyProps) => any;
  export const FunnelChart: (p: AnyProps) => any;
  export const Treemap: (p: AnyProps) => any;
  export const ResponsiveContainer: (p: { width?: string|number; height?: string|number; aspect?: number; children?: any; className?: string }) => any;
  export const XAxis: (p: AnyProps) => any;
  export const YAxis: (p: AnyProps) => any;
  export const ZAxis: (p: AnyProps) => any;
  export const CartesianGrid: (p: AnyProps) => any;
  export const Tooltip: (p: AnyProps) => any;
  export const Legend: (p: AnyProps) => any;
  export const Bar: (p: AnyProps) => any;
  export const Line: (p: AnyProps) => any;
  export const Area: (p: AnyProps) => any;
  export const Pie: (p: AnyProps) => any;
  export const Cell: (p: AnyProps) => any;
  export const Radar: (p: AnyProps) => any;
  export const PolarGrid: (p: AnyProps) => any;
  export const PolarAngleAxis: (p: AnyProps) => any;
  export const PolarRadiusAxis: (p: AnyProps) => any;
  export const Scatter: (p: AnyProps) => any;
  export const ReferenceLine: (p: AnyProps) => any;
  export const ReferenceDot: (p: AnyProps) => any;
  export const ReferenceArea: (p: AnyProps) => any;
  export const Brush: (p: AnyProps) => any;
  export const LabelList: (p: AnyProps) => any;
  export const Label: (p: AnyProps) => any;
  export const Funnel: (p: AnyProps) => any;
}

declare module 'sonner' {
  interface Toast {
    (message: string, options?: any): any;
    success(message: string, options?: any): any;
    error(message: string, options?: any): any;
    warning(message: string, options?: any): any;
    info(message: string, options?: any): any;
    loading(message: string, options?: any): any;
    dismiss(id?: any): void;
    custom(jsx: any, options?: any): any;
    promise<T>(promise: Promise<T>, options: {
      loading: string;
      success: string | ((data: T) => string);
      error: string | ((err: any) => string);
    }): Promise<T>;
  }
  export const toast: Toast;
  export const Toaster: (p: any) => any;
}

declare module '@tanstack/react-query' {
  export function useQuery<T = any>(options: {
    queryKey: any[]; queryFn: () => Promise<T>;
    enabled?: boolean; staleTime?: number; gcTime?: number;
    retry?: number | boolean; refetchOnWindowFocus?: boolean;
    refetchInterval?: number | false; select?: (data: any) => T;
    initialData?: T; placeholderData?: any;
    onSuccess?: (data: T) => void; onError?: (err: any) => void;
    [k: string]: any;
  }): { data: T | undefined; isLoading: boolean; isFetching: boolean; isError: boolean; isSuccess: boolean; error: any; refetch: () => Promise<any>; status: string; };

  export function useMutation<TData = any, TVariables = any>(options: {
    mutationFn: (vars: TVariables) => Promise<TData>;
    onSuccess?: (data: TData, vars: TVariables) => void;
    onError?: (err: any, vars: TVariables) => void;
    onSettled?: (data: TData | undefined, error: any, vars: TVariables) => void;
    onMutate?: (vars: TVariables) => void;
  }): { mutate: (vars: TVariables) => void; mutateAsync: (vars: TVariables) => Promise<TData>; isPending: boolean; isError: boolean; isSuccess: boolean; error: any; data: TData | undefined; reset: () => void; };

  export function useQueryClient(): {
    invalidateQueries(opts?: { queryKey?: any[]; exact?: boolean }): Promise<void>;
    setQueryData<T>(queryKey: any[], updater: any): void;
    getQueryData<T = any>(queryKey: any[]): T | undefined;
    refetchQueries(opts?: { queryKey?: any[] }): Promise<void>;
    resetQueries(opts?: { queryKey?: any[] }): Promise<void>;
    prefetchQuery(opts: { queryKey: any[]; queryFn: () => Promise<any> }): Promise<void>;
    removeQueries(opts?: { queryKey?: any[] }): void;
    clear(): void;
  };

  export class QueryClient { constructor(config?: any); [k: string]: any; }
  export function QueryClientProvider(props: { client: QueryClient; children: any }): any;
  export function useIsFetching(filters?: any): number;
  export function useIsMutating(filters?: any): number;
}

declare module 'react-router-dom' {
  export function useNavigate(): (path: string, options?: { replace?: boolean; state?: any }) => void;
  export function useParams<T extends Record<string, string>>(): T;
  export function useLocation(): { pathname: string; search: string; hash: string; state: any };
  export function useSearchParams(): [URLSearchParams, (params: any) => void];
  export function Link(props: { to: string; children?: any; className?: string; [k: string]: any }): any;
  export function NavLink(props: { to: string; children?: any; className?: string | ((args: { isActive: boolean }) => string); end?: boolean; [k: string]: any }): any;
  export function Navigate(props: { to: string; replace?: boolean }): any;
  export function Outlet(): any;
}
`

// ─── Quick-prompt chips shown when chat is empty ──────────────────────────────

const QUICK_PROMPTS = [
  { label: 'Data table', prompt: 'Build a full data table that fetches from an API. Include search, column sorting, and a delete button per row.' },
  { label: 'Charts dashboard', prompt: 'Create a dashboard with KPI cards at the top and a bar chart + line chart using recharts with mock data.' },
  { label: 'CRUD form', prompt: 'Build a create/edit form with input validation, a save mutation, and toast feedback on success/error.' },
  { label: 'List + detail', prompt: 'Build a master-detail layout: left panel shows a searchable list, right panel shows the selected item\'s details.' },
]

// ─── Default template ─────────────────────────────────────────────────────────

const DEFAULT_TEMPLATE = `import React, { useState, useEffect } from 'react'
// Uncomment to call your APIs:
// import client from '../../core/api/client'
// Available packages: recharts, lucide-react, sonner, @tanstack/react-query

export default function Page() {
  const [count, setCount] = useState(0)

  return (
    <div className="p-6 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Custom Page</h1>
      <p className="text-slate-500 mb-6">
        This is a real <code className="bg-slate-100 px-1 rounded text-sm">.jsx</code> file on disk.
        Edit here in Monaco or open it directly in VS Code — full imports work.
      </p>
      <button
        onClick={() => setCount(c => c + 1)}
        className="px-4 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 font-semibold text-sm"
      >
        Clicked {count} times
      </button>
    </div>
  )
}
`

// Singleton QueryClient for the live preview sandbox
const PREVIEW_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
})

// ─── ErrorBoundary for the preview panel ─────────────────────────────────────

class PreviewErrorBoundary extends React.Component<any, any> {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(err) { return { error: err } }
  render() {
    if (this.state.error) {
      return (
        <div className="p-6">
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="text-sm font-semibold text-red-700 mb-1">Runtime Error</p>
            <pre className="text-xs text-red-600 whitespace-pre-wrap font-mono">
              {this.state.error.message}
            </pre>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Compile JSX source → React component (preview only) ─────────────────────

function compileSource(source) {
  const previewSrc = source
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]*['"];?\s*$/gm, '')
    .replace(/^import\s+['"][^'"]*['"];?\s*$/gm, '')
    .replace(/^export\s+default\s+/gm, '')
    .replace(/^export\s+\{[^}]*\};?\s*$/gm, '')
    .replace(/^export\s+/gm, '')

  const result = Babel.transform(previewSrc, {
    presets: ['react'],
    filename: 'page.jsx',
  })

  // Build param names + values from all available packages.
  // Recharts and lucide-react share some names (BarChart, LineChart, PieChart…).
  // new Function with "use strict" in the body rejects duplicate param names,
  // so we filter lucide keys to only the ones not already covered by recharts.
  const rechartsKeys = Object.keys(Recharts)
  const rechartsSet  = new Set(rechartsKeys)
  const lucideKeys   = Object.keys(LucideAll).filter(k => !rechartsSet.has(k))

  const paramNames = [
    // React core
    'React', 'useState', 'useEffect', 'useRef', 'useMemo', 'useCallback',
    'useReducer', 'useContext', 'useLayoutEffect',
    // Platform API client
    'client',
    // react-query
    'useQuery', 'useMutation', 'useQueryClient',
    // sonner
    'toast',
    // recharts (all exports)
    ...rechartsKeys,
    // lucide-react (non-conflicting icons only)
    ...lucideKeys,
  ]

  const paramValues = [
    React, React.useState, React.useEffect, React.useRef,
    React.useMemo, React.useCallback, React.useReducer,
    React.useContext, React.useLayoutEffect,
    client,
    useQuery, useMutation, useQueryClient,
    toast,
    ...rechartsKeys.map(k => Recharts[k]),
    ...lucideKeys.map(k => LucideAll[k]),
  ]

  const factory = new Function(
    ...paramNames,
    `"use strict";
${result.code}
if (typeof Page !== 'undefined') return Page;
if (typeof App  !== 'undefined') return App;
throw new Error('No component found — name your component Page or App.');`
  )

  return factory(...paramValues)
}

// ─── Parse AI response into text/code segments ────────────────────────────────

function parseAIContent(content) {
  const parts: any[] = []
  const regex = /```(?:jsx?|tsx?|js|ts)\n([\s\S]*?)```/g
  let lastIndex = 0
  let match
  while ((match = regex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const text = content.slice(lastIndex, match.index).trim()
      if (text) parts.push({ type: 'text', content: text })
    }
    parts.push({ type: 'code', content: match[1].trimEnd() })
    lastIndex = match.index + match[0].length
  }
  const remaining = content.slice(lastIndex).trim()
  if (remaining) parts.push({ type: 'text', content: remaining })
  return parts
}

// ─── Main editor component ────────────────────────────────────────────────────

export default function CustomPageEditor() {
  const { pageCode } = useParams()
  const isNew = !pageCode || pageCode === 'new'
  const navigate = useNavigate()
  const qc = useQueryClient()

  // Form state
  const [code,        setCode]        = useState(isNew ? '' : null)
  const [title,       setTitle]       = useState('')
  const [description, setDescription] = useState('')
  const [isActive,    setIsActive]    = useState(true)
  const [moduleCode,  setModuleCode]  = useState('')
  const [orderIndex,  setOrderIndex]  = useState(50)
  const [source,      setSource]      = useState(DEFAULT_TEMPLATE)
  const [showMeta,    setShowMeta]    = useState(isNew)

  // Preview state
  const [previewKey,    setPreviewKey]    = useState(0)
  const [compileStatus, setCompileStatus] = useState({ type: 'idle', message: '' })
  const [showPreview,   setShowPreview]   = useState(true)

  // AI state
  const [showAI,    setShowAI]    = useState(false)
  const [aiInput,   setAiInput]   = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiMessages, setAiMessages] = useState([
    {
      role: 'assistant',
      content: "Hi! I can generate complete React pages or modify your existing code. Describe what you want to build, or pick a quick start below.",
    },
  ])

  // Refs
  const previewContainerRef = useRef<any>(null)
  const previewRootRef      = useRef<any>(null)
  const debounceRef         = useRef<any>(null)
  const aiMessagesEndRef    = useRef<any>(null)
  const aiInputRef          = useRef<any>(null)

  // Auto-scroll AI messages
  useEffect(() => {
    aiMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [aiMessages, aiLoading])

  // Fetch modules for the module selector
  const { data: modules = [] } = useQuery({
    queryKey: ['modules-all'],
    queryFn:  () => client.get('/modules?all=true').then(r => r.data),
  })

  // Fetch existing page
  const { isLoading: loadingPage, data: pageData } = useQuery({
    queryKey: ['custom-page', pageCode],
    queryFn: () => customPageApi.get(pageCode),
    enabled: !isNew,
  })

  useEffect(() => {
    if (!pageData) return
    setCode(pageData.page_code)
    setTitle(pageData.page_title)
    setDescription(pageData.description || '')
    setIsActive(pageData.is_active)
    setModuleCode(pageData.module_code || '')
    setOrderIndex(pageData.order_index ?? 50)
    setSource(pageData.source_code || DEFAULT_TEMPLATE)
  }, [pageData])

  const saveMutation = useMutation({
    mutationFn: (payload: any) =>
      isNew
        ? customPageApi.create(payload)
        : customPageApi.update(pageCode, payload),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['custom-pages'] })
      toast.success(isNew ? 'Page created' : 'Page saved')
      if (isNew) navigate(`/admin/custom-pages/${data.page_code}`, { replace: true })
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Save failed'),
  })

  const handleSave = () => {
    if (!code?.trim()) { toast.error('Page Code is required'); return }
    if (!title.trim()) { toast.error('Page Title is required'); return }
    saveMutation.mutate({
      page_code:   code.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
      page_title:  title.trim(),
      description: description.trim() || null,
      icon:        'FileCode2',
      source_code: source,
      is_active:   isActive,
      module_code: moduleCode || null,
      order_index: Number(orderIndex) || 50,
    })
  }

  // ── AI: send message ────────────────────────────────────────────────────────

  const sendAIMessage = async (overrideMsg) => {
    const msg = (overrideMsg ?? aiInput).trim()
    if (!msg || aiLoading) return
    setAiInput('')
    setAiMessages(prev => [...prev, { role: 'user', content: msg }])
    setAiLoading(true)
    try {
      const history = aiMessages
        .filter(m => m.role !== 'system')
        .map(m => ({ role: m.role, content: m.content }))
      const res = await customPageApi.aiAssist({
        message:     msg,
        source_code: source,
        page_title:  title || 'Custom Page',
        history,
      })
      setAiMessages(prev => [...prev, { role: 'assistant', content: res.content }])
    } catch (err) {
      toast.error(err.response?.data?.detail || 'AI request failed')
      setAiMessages(prev => [
        ...prev,
        { role: 'assistant', content: 'Sorry, something went wrong. Make sure `ANTHROPIC_API_KEY` is set in your backend .env file.' },
      ])
    } finally {
      setAiLoading(false)
    }
  }

  // ── Preview rendering ───────────────────────────────────────────────────────

  const renderPreview = useCallback((src) => {
    if (!previewContainerRef.current) return
    try {
      const Component = compileSource(src)
      if (!previewRootRef.current) {
        previewRootRef.current = ReactDOM.createRoot(previewContainerRef.current)
      }
      previewRootRef.current.render(
        <QueryClientProvider client={PREVIEW_QUERY_CLIENT}>
          <PreviewErrorBoundary key={previewKey}>
            <Component />
          </PreviewErrorBoundary>
        </QueryClientProvider>
      )
      setPreviewKey(k => k + 1)
      setCompileStatus({ type: 'ok', message: 'Compiled successfully' })
    } catch (err) {
      setCompileStatus({ type: 'error', message: err.message })
    }
  }, [])   // eslint-disable-line

  useEffect(() => {
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      if (showPreview) renderPreview(source)
    }, 600)
    return () => clearTimeout(debounceRef.current)
  }, [source, showPreview, renderPreview])

  useEffect(() => {
    if (!isNew && source && source !== DEFAULT_TEMPLATE) renderPreview(source)
  }, [])   // eslint-disable-line

  // When preview is hidden the DOM node unmounts; drop the stale root so a
  // fresh one is created on the new node when the preview is shown again.
  // Defer the actual unmount call to avoid the "synchronous unmount during
  // render" React warning — null the ref first so nothing re-renders into it.
  useEffect(() => {
    if (!showPreview) {
      const stale = previewRootRef.current
      previewRootRef.current = null
      setTimeout(() => stale?.unmount(), 0)
    }
  }, [showPreview])

  useEffect(() => {
    return () => {
      previewRootRef.current?.unmount()
      previewRootRef.current = null
    }
  }, [])

  // ── Monaco mount: type defs + Ctrl+S ───────────────────────────────────────

  const handleSaveRef = useRef(handleSave)
  useEffect(() => { handleSaveRef.current = handleSave })

  const handleEditorMount = useCallback((editor, monaco) => {
    // TypeScript language service configuration (drives JS IntelliSense too)
    monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
      jsx:                          monaco.languages.typescript.JsxEmit.React,
      jsxFactory:                   'React.createElement',
      allowJs:                      true,
      allowSyntheticDefaultImports: true,
      esModuleInterop:              true,
      target:                       monaco.languages.typescript.ScriptTarget.ESNext,
      moduleResolution:             monaco.languages.typescript.ModuleResolutionKind.NodeJs,
      lib:                          ['es2020', 'dom'],
    })
    monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: false,
      noSyntaxValidation:   false,
    })
    // Inject type stubs — gives React hook signatures + package autocompletion
    monaco.languages.typescript.javascriptDefaults.addExtraLib(
      PLATFORM_TYPES, 'file:///platform-globals.d.ts'
    )
    monaco.languages.typescript.javascriptDefaults.addExtraLib(
      MODULE_TYPES, 'file:///node_modules-types.d.ts'
    )
    // Ctrl+S → save (uses ref to always have fresh values)
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      handleSaveRef.current()
    })
  }, [])

  const monacoOptions = {
    fontSize:              13,
    fontFamily:            "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
    fontLigatures:         true,
    minimap:               { enabled: false },
    scrollBeyondLastLine:  false,
    lineNumbers:           'on',
    wordWrap:              'on',
    tabSize:               2,
    renderWhitespace:      'boundary',
    bracketPairColorization: { enabled: true },
    smoothScrolling:       true,
    cursorBlinking:        'smooth',
    padding:               { top: 16, bottom: 16 },
    suggest:               { showKeywords: true, showSnippets: true, showClasses: true, showFunctions: true },
    quickSuggestions:      { other: true, comments: false, strings: true },
    parameterHints:        { enabled: true },
  }

  if (!isNew && loadingPage) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    )
  }

  // Layout widths
  const bothOpen      = showPreview && showAI
  const editorClass   = `flex flex-col min-h-0 border-r border-slate-700 ${showPreview || showAI ? 'flex-1 min-w-[260px]' : 'w-full'}`
  const previewClass  = `flex flex-col bg-white overflow-hidden border-r border-slate-700 flex-shrink-0 ${bothOpen ? 'w-[36%]' : 'w-1/2'}`

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-slate-900">

      {/* ── Toolbar ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 px-4 py-2.5 bg-slate-800 border-b border-slate-700 flex-shrink-0">
        <button
          onClick={() => navigate('/admin/custom-pages')}
          className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700 transition-colors"
          title="Back to list"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        <div className="h-4 w-px bg-slate-600" />

        {/* Page code */}
        <input
          value={code ?? ''}
          onChange={e => setCode(e.target.value)}
          placeholder="page-code"
          className="w-36 px-2.5 py-1 text-xs font-mono bg-slate-700 border border-slate-600 text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-violet-500 placeholder-slate-500"
        />

        {/* Page title */}
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Page Title"
          className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-slate-700 border border-slate-600 text-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-violet-500 placeholder-slate-500"
        />

        <div className="flex items-center gap-1.5">
          {/* Meta settings */}
          <button
            onClick={() => setShowMeta(v => !v)}
            title="Page settings"
            className={`p-1.5 rounded-lg transition-colors ${showMeta ? 'text-violet-400 bg-violet-500/10' : 'text-slate-400 hover:text-white hover:bg-slate-700'}`}
          >
            <Settings className="h-4 w-4" />
          </button>

          {/* Toggle preview */}
          <button
            onClick={() => setShowPreview(v => !v)}
            title={showPreview ? 'Hide preview' : 'Show preview'}
            className={`p-1.5 rounded-lg transition-colors ${showPreview ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-400 hover:text-white hover:bg-slate-700'}`}
          >
            {showPreview ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>

          {/* Force re-run */}
          <button
            onClick={() => renderPreview(source)}
            title="Re-run preview"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
          >
            <Play className="h-4 w-4" />
          </button>

          <div className="h-4 w-px bg-slate-600 mx-1" />

          {/* AI toggle */}
          <button
            onClick={() => setShowAI(v => !v)}
            title={showAI ? 'Close AI assistant' : 'Open AI assistant'}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              showAI
                ? 'text-violet-300 bg-violet-500/20 border border-violet-500/30'
                : 'text-slate-300 hover:text-white bg-slate-700 hover:bg-slate-600'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            AI
          </button>

          {/* Save */}
          <button
            onClick={handleSave}
            disabled={saveMutation.isPending}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            {saveMutation.isPending
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <Save className="h-3.5 w-3.5" />
            }
            Save
          </button>
        </div>
      </div>

      {/* ── Meta panel ───────────────────────────────────────────────────── */}
      {showMeta && (
        <div className="flex items-center gap-3 px-4 py-2 bg-slate-800/60 border-b border-slate-700/60 flex-shrink-0">
          <input
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Description (optional)"
            className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-slate-700/60 border border-slate-600/60 text-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-violet-500 placeholder-slate-500"
          />
          {/* Module attachment */}
          <select
            value={moduleCode}
            onChange={e => setModuleCode(e.target.value)}
            className="px-2.5 py-1 text-xs bg-slate-700/60 border border-slate-600/60 text-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-violet-500"
          >
            <option value="">No module (standalone)</option>
            {modules.map(m => (
              <option key={m.module_code} value={m.module_code}>{m.module_name}</option>
            ))}
          </select>
          {/* Order within module */}
          <input
            type="number"
            value={orderIndex}
            onChange={e => setOrderIndex(Number(e.target.value))}
            placeholder="Order"
            min={0}
            className="w-16 px-2.5 py-1 text-xs bg-slate-700/60 border border-slate-600/60 text-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-violet-500 placeholder-slate-500"
            title="Sort order within module"
          />
          <label className="flex items-center gap-2 cursor-pointer flex-shrink-0">
            <input
              type="checkbox"
              checked={isActive}
              onChange={e => setIsActive(e.target.checked)}
              className="h-3.5 w-3.5 rounded text-violet-600"
            />
            <span className="text-xs text-slate-400">Active</span>
          </label>
        </div>
      )}

      {/* ── Editor + Preview + AI ─────────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0">

        {/* Monaco Editor */}
        <div className={editorClass}>
          <Editor
            height="100%"
            defaultLanguage="javascript"
            value={source}
            onChange={(val) => setSource(val ?? '')}
            onMount={handleEditorMount}
            theme="vs-dark"
            options={monacoOptions as any}
          />
        </div>

        {/* Live Preview */}
        {showPreview && (
          <div className={previewClass}>
            <div className="flex-1 overflow-auto" ref={previewContainerRef} />
          </div>
        )}

        {/* AI Assistant Panel */}
        {showAI && (
          <div className="w-[350px] flex-shrink-0 flex flex-col bg-slate-900 border-l border-slate-700/80">

            {/* Panel header */}
            <div className="flex items-center gap-2 px-3 py-2.5 bg-slate-800 border-b border-slate-700 flex-shrink-0">
              <div className="w-6 h-6 rounded-lg bg-violet-600/20 border border-violet-500/30 flex items-center justify-center flex-shrink-0">
                <Bot className="h-3.5 w-3.5 text-violet-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-200 leading-none">AI Assistant</p>
                <p className="text-[10px] text-slate-500 leading-none mt-0.5">React code assistant</p>
              </div>
              <button
                onClick={() => setAiMessages([{
                  role: 'assistant',
                  content: "Chat cleared. What do you want to build?",
                }])}
                title="Clear chat"
                className="p-1 text-slate-500 hover:text-slate-300 rounded transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setShowAI(false)}
                title="Close"
                className="p-1 text-slate-500 hover:text-slate-300 rounded transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3 min-h-0">
              {aiMessages.map((msg, i) => (
                <div key={i}>
                  {msg.role === 'user' ? (
                    <div className="flex justify-end">
                      <div className="max-w-[88%] bg-violet-600 text-white text-xs rounded-2xl rounded-tr-sm px-3 py-2 leading-relaxed">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {parseAIContent(msg.content).map((part, j) =>
                        part.type === 'text' ? (
                          <p key={j} className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                            {part.content}
                          </p>
                        ) : (
                          <div key={j} className="rounded-xl overflow-hidden border border-slate-700">
                            <div className="flex items-center justify-between px-3 py-1.5 bg-slate-800 border-b border-slate-700">
                              <span className="text-[10px] font-mono text-slate-400">JSX</span>
                              <button
                                onClick={() => {
                                  setSource(part.content)
                                  toast.success('Applied to editor')
                                }}
                                className="text-[10px] font-semibold text-violet-400 hover:text-violet-300 transition-colors"
                              >
                                Apply to editor ↑
                              </button>
                            </div>
                            <pre className="p-3 text-[11px] font-mono text-emerald-300 bg-slate-800/60 overflow-x-auto leading-relaxed max-h-[240px] overflow-y-auto">
                              {part.content.length > 800
                                ? part.content.slice(0, 800) + '\n… (apply to see full code)'
                                : part.content}
                            </pre>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              ))}

              {/* Thinking indicator */}
              {aiLoading && (
                <div className="flex items-center gap-2 py-1">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400 flex-shrink-0" />
                  <span className="text-[11px] text-slate-400">Generating code…</span>
                </div>
              )}

              <div ref={aiMessagesEndRef} />
            </div>

            {/* Quick prompts — shown only on fresh chat */}
            {aiMessages.length === 1 && !aiLoading && (
              <div className="px-3 pb-2 flex flex-wrap gap-1.5 flex-shrink-0">
                {QUICK_PROMPTS.map(qp => (
                  <button
                    key={qp.label}
                    onClick={() => sendAIMessage(qp.prompt)}
                    className="px-2.5 py-1 text-[11px] font-medium text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/20 rounded-full transition-colors"
                  >
                    {qp.label}
                  </button>
                ))}
              </div>
            )}

            {/* Input */}
            <div className="p-3 border-t border-slate-700 flex-shrink-0">
              <div className="flex gap-2 items-end">
                <textarea
                  ref={aiInputRef}
                  value={aiInput}
                  onChange={e => setAiInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      (sendAIMessage as any)()
                    }
                  }}
                  placeholder="Describe what to build or change…"
                  rows={2}
                  disabled={aiLoading}
                  className="flex-1 resize-none px-3 py-2 text-xs bg-slate-800 border border-slate-700 text-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-violet-500 placeholder-slate-500 disabled:opacity-50"
                />
                <button
                  onClick={() => (sendAIMessage as any)()}
                  disabled={aiLoading || !aiInput.trim()}
                  className="p-2.5 bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white rounded-xl transition-colors flex-shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-[10px] text-slate-600 mt-1.5">Enter to send · Shift+Enter for newline</p>
            </div>

          </div>
        )}
      </div>

      {/* ── Status bar ───────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-4 py-1.5 bg-slate-800 border-t border-slate-700 flex-shrink-0">
        {compileStatus.type === 'ok' && (
          <>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-[11px] text-emerald-400">{compileStatus.message}</span>
          </>
        )}
        {compileStatus.type === 'error' && (
          <>
            <XCircle className="h-3.5 w-3.5 text-red-400" />
            <span className="text-[11px] text-red-400 font-mono truncate max-w-xs">{compileStatus.message}</span>
          </>
        )}
        {compileStatus.type === 'idle' && (
          <span className="text-[11px] text-slate-500">Ready — start typing to see live preview</span>
        )}
        <div className="ml-auto flex items-center gap-3">
          <span className="text-[10px] text-slate-600">Ctrl+S to save</span>
          <span className="text-[10px] text-slate-500">Preview strips imports · real file keeps them</span>
          <span className="text-[10px] text-slate-600">Physical .jsx · Vite HMR</span>
        </div>
      </div>

    </div>
  )
}
