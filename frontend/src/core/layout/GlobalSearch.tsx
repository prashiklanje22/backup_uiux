import { useMemo, useRef, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Search } from "lucide-react"

type FormItem = {
    name: string
    module: string
    path: string
}

type Props = {
    open: boolean
    search: string
    setSearch: React.Dispatch<React.SetStateAction<string>>
    forms: FormItem[]
    onClose: () => void
}

export default function GlobalSearch({
    open,
    search,
    setSearch,
    forms,
    onClose,
}: Props) {

    const navigate = useNavigate()
    const [selectedIndex, setSelectedIndex] = useState(0)
    const boxRef = useRef<HTMLDivElement>(null)

    const results = useMemo(() => {

        const text = search.trim().toLowerCase()

        if (!text) return []

        return forms.filter(f => {

            const name = f.name.toLowerCase()
            const module = f.module.toLowerCase()

            return (
                name.includes(text) ||
                module.includes(text)
            )

        })
            .sort((a, b) => {

                const aStarts = a.name.toLowerCase().startsWith(text)
                const bStarts = b.name.toLowerCase().startsWith(text)

                if (aStarts && !bStarts) return -1
                if (!aStarts && bStarts) return 1

                return a.name.localeCompare(b.name)

            })

    }, [search, forms])


    useEffect(() => {
        setSelectedIndex(0)
    }, [search])

    useEffect(() => {

        function handleKey(e: KeyboardEvent) {

            if (e.key === "Escape") {
                onClose()
                return
            }

            if (e.key === "ArrowDown") {
                e.preventDefault()

                setSelectedIndex(i =>
                    Math.min(i + 1, results.length - 1)
                )

                return
            }

            if (e.key === "ArrowUp") {
                e.preventDefault()

                setSelectedIndex(i =>
                    Math.max(i - 1, 0)
                )

                return
            }

            if (e.key === "Enter") {

                if (results[selectedIndex]) {

                    navigate(results[selectedIndex].path)

                    onClose()
                }
            }
        }

        function handleClick(e: MouseEvent) {

            if (
                boxRef.current &&
                !boxRef.current.contains(e.target as Node)
            ) {
                onClose()
            }
        }

        document.addEventListener("keydown", handleKey)
        document.addEventListener("mousedown", handleClick)

        return () => {
            document.removeEventListener("keydown", handleKey)
            document.removeEventListener("mousedown", handleClick)
        }

    }, [onClose, results, selectedIndex, navigate])

    if (!open) return null

    return (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div
                ref={boxRef}
                className="bg-white w-[560px] rounded-2xl shadow-2xl border border-gray-200 overflow-hidden"
            >

                <div className="flex items-center gap-3 px-5 py-4 border-b bg-white">

                    <Search className="w-5 h-5 text-gray-400 mr-3" />

                    <input
                        autoFocus
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search forms, modules..."
                        className="flex-1 text-base bg-transparent outline-none placeholder:text-gray-400"
                    />

                </div>

                <div className="max-h-[450px] overflow-auto">

                    {results.length === 0 ? (

                        <div className="flex flex-col items-center justify-center py-12">

                            <Search className="w-10 h-10 text-gray-300 mb-3" />

                            <p className="text-gray-700 font-medium">
                                No forms found
                            </p>

                            <p className="text-sm text-gray-400 mt-1">
                                Try another keyword
                            </p>

                        </div>

                    ) : (

                        results.map((item, index) => (

                            <button
                                ref={(el) => {
                                    if (selectedIndex === index) {
                                        el?.scrollIntoView({
                                            block: "nearest",
                                            behavior: "smooth",
                                        })
                                    }
                                }}
                                key={item.path}
                                onClick={() => {
                                    navigate(item.path)
                                    onClose()
                                }}
                                className={`w-full text-left px-5 py-3 transition-all duration-150 ${selectedIndex === index
                                    ? "bg-indigo-50 border-l-4 border-indigo-600"
                                    : "hover:bg-gray-50"
                                    }`}
                            >

                                <div className="text-[15px] font-semibold text-gray-800">
                                    {item.name}
                                </div>

                                <div className="mt-2">

                                    <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-1 text-[11px] font-medium text-indigo-700">

                                        {item.module}

                                    </span>

                                </div>

                            </button>

                        ))

                    )}

                </div>

                <div className="flex items-center justify-between px-5 py-3 border-t bg-gray-50 text-xs text-gray-500">

                    <span>{results.length} Results</span>

                    <div className="flex gap-4">

                        <span>↑ ↓ Navigate</span>

                        <span>Enter Open</span>

                        <span>Esc Close</span>

                    </div>
                </div>
            </div>
        </div>
    )
}