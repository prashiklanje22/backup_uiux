import React from 'react'
import {
  Image,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Eye,
  Trash2,
} from 'lucide-react'

export type HeaderFooterConfig = {
  header: {
    enabled: boolean
    logo: string | null
    logoPosition: 'left' | 'center' | 'right'
    companyName: string
    reportTitle: string
    subtitle: string
  }
  footer: {
    enabled: boolean
    left: string
    center: string
    right: string
    showPageNumber: boolean
  }
}

interface Props {
  config: HeaderFooterConfig
  onChange: React.Dispatch<React.SetStateAction<HeaderFooterConfig>>
}

export default function HeaderFooterDesigner({
  config,
  onChange,
}: Props) {

  const updateHeader = (
    key: keyof HeaderFooterConfig['header'],
    value: any
  ) => {
    onChange(prev => ({
      ...prev,
      header: {
        ...prev.header,
        [key]: value,
      },
    }))
  }

  const updateFooter = (
    key: keyof HeaderFooterConfig['footer'],
    value: any
  ) => {
    onChange(prev => ({
      ...prev,
      footer: {
        ...prev.footer,
        [key]: value,
      },
    }))
  }

  const handleLogoUpload = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]

    if (!file) return

    if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(file.type)) {
      alert('Please upload PNG, JPG or SVG image.')
      return
    }

    if (file.size > 2 * 1024 * 1024) {
      alert('Logo must be smaller than 2 MB.')
      return
    }

    const reader = new FileReader()

    reader.onload = () => {
      updateHeader('logo', reader.result as string)
    }

    reader.readAsDataURL(file)
  }

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">

      <div className="max-w-5xl mx-auto space-y-6">

        {/* ============================================================
            HEADER
        ============================================================ */}

        <div className="bg-white rounded-xl border border-slate-200">

          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-semibold text-slate-800">
              Header Design
            </h2>

            <p className="text-xs text-slate-400 mt-1">
              Configure the header that will be used for report exports.
            </p>
          </div>
          
          <div className="p-5 space-y-5">

            {/* Enable Header */}

            <label className="flex items-center gap-2 cursor-pointer">

              <input
                type="checkbox"
                checked={config.header.enabled}
                onChange={e =>
                  updateHeader(
                    'enabled',
                    e.target.checked
                  )
                }
                className="h-4 w-4 text-indigo-600 rounded"
              />

              <span className="text-sm font-medium text-slate-700">
                Enable Header
              </span>

            </label>

            {config.header.enabled && (
              <>

                {/* Logo */}

                <div>
                  <label className="text-xs font-semibold text-slate-600">
                    Logo
                  </label>

                  <div className="flex items-center gap-3 mt-2">

                    {config.header.logo && (
                      <div className="relative">

                        <img
                          src={config.header.logo}
                          alt="Report logo"
                          className="h-14 w-14 object-contain rounded-lg border border-slate-200 bg-white"
                        />

                        <button
                          type="button"
                          onClick={() =>
                            updateHeader('logo', null)
                          }
                          className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center"
                          title="Remove logo"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>

                      </div>
                    )}

                    <label className="cursor-pointer">

                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700">

                        <Image className="h-4 w-4" />

                        {config.header.logo
                          ? 'Change Logo'
                          : 'Upload Logo'}

                      </div>

                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/svg+xml"
                        className="hidden"
                        onChange={handleLogoUpload}
                      />

                    </label>

                  </div>

                  <p className="text-[11px] text-slate-400 mt-1">
                    PNG, JPG or SVG. Maximum 2 MB.
                  </p>
                </div>

                {/* Logo Position */}

                <div>

                  <label className="text-xs font-semibold text-slate-600">
                    Logo Position
                  </label>

                  <div className="flex gap-2 mt-2">

                    {[
                      {
                        value: 'left',
                        label: 'Left',
                        Icon: AlignLeft,
                      },
                      {
                        value: 'center',
                        label: 'Center',
                        Icon: AlignCenter,
                      },
                      {
                        value: 'right',
                        label: 'Right',
                        Icon: AlignRight,
                      },
                    ].map(({ value, label, Icon }) => {

                      const selected =
                        config.header.logoPosition === value

                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() =>
                            updateHeader(
                              'logoPosition',
                              value
                            )
                          }
                          className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-all"
                          style={
                            selected
                              ? {
                                  background: '#eef2ff',
                                  color: '#4f46e5',
                                  borderColor: '#a5b4fc',
                                }
                              : {
                                  background: '#fff',
                                  color: '#64748b',
                                  borderColor: '#e2e8f0',
                                }
                          }
                        >
                          <Icon className="h-4 w-4" />
                          {label}
                        </button>
                      )
                    })}

                  </div>

                </div>

                {/* Company Name */}

                <div>

                  <label className="text-xs font-semibold text-slate-600">
                    Company Name
                  </label>

                  <input
                    className="input mt-1"
                    style={{ background: '#fff', color: '#1e293b', borderColor: '#e2e8f0' }}
                    value={config.header.companyName}
                    onChange={e =>
                      updateHeader(
                        'companyName',
                        e.target.value
                      )
                    }
                    placeholder="ABC Technologies"
                  />

                </div>

                {/* Report Title */}

                <div>

                  <label className="text-xs font-semibold text-slate-600">
                    Report Title
                  </label>

                  <input
                    className="input mt-1"
                    style={{ background: '#fff', color: '#1e293b', borderColor: '#e2e8f0' }}
                    value={config.header.reportTitle}
                    onChange={e =>
                      updateHeader(
                        'reportTitle',
                        e.target.value
                      )
                    }
                    placeholder="Budget Summary Report"
                  />

                </div>

                {/* Subtitle */}

                <div>

                  <label className="text-xs font-semibold text-slate-600">
                    Subtitle
                  </label>

                  <input
                    className="input mt-1"
                    style={{ background: '#fff', color: '#1e293b', borderColor: '#e2e8f0' }}
                    value={config.header.subtitle}
                    onChange={e =>
                      updateHeader(
                        'subtitle',
                        e.target.value
                      )
                    }
                    placeholder="Financial Year 2026-27"
                  />

                </div>

              </>
            )}

          </div>
        </div>


        {/* ============================================================
            FOOTER
        ============================================================ */}

        <div className="bg-white rounded-xl border border-slate-200">

          <div className="px-5 py-4 border-b border-slate-200">

            <h2 className="font-semibold text-slate-800">
              Footer Design
            </h2>

            <p className="text-xs text-slate-400 mt-1">
              Configure the footer that will be used for report exports.
            </p>

          </div>

          <div className="p-5 space-y-5">

            {/* Enable Footer */}

            <label className="flex items-center gap-2 cursor-pointer">

              <input
                type="checkbox"
                checked={config.footer.enabled}
                onChange={e =>
                  updateFooter(
                    'enabled',
                    e.target.checked
                  )
                }
                className="h-4 w-4 text-indigo-600 rounded"
              />

              <span className="text-sm font-medium text-slate-700">
                Enable Footer
              </span>

            </label>

            {config.footer.enabled && (
              <>

                {/* Footer Columns */}

                <div className="grid grid-cols-3 gap-4">

                  {/* Left */}

                  <div>

                    <label className="text-xs font-semibold text-slate-600">
                      Left
                    </label>

                    <input
                      className="input mt-1"
                      style={{ background: '#fff', color: '#1e293b', borderColor: '#e2e8f0' }}
                      value={config.footer.left}
                      onChange={e =>
                        updateFooter(
                          'left',
                          e.target.value
                        )
                      }
                      placeholder="Confidential"
                    />

                  </div>

                  {/* Center */}

                  <div>

                    <label className="text-xs font-semibold text-slate-600">
                      Center
                    </label>

                    <input
                      className="input mt-1"
                      style={{ background: '#fff', color: '#1e293b', borderColor: '#e2e8f0' }}
                      value={config.footer.center}
                      onChange={e =>
                        updateFooter(
                          'center',
                          e.target.value
                        )
                      }
                      placeholder="ABC Technologies"
                    />

                  </div>

                  {/* Right */}

                  <div>

                    <label className="text-xs font-semibold text-slate-600">
                      Right
                    </label>

                    <input
                      className="input mt-1"
                      style={{ background: '#fff', color: '#1e293b', borderColor: '#e2e8f0' }}
                      value={config.footer.right}
                      onChange={e =>
                        updateFooter(
                          'right',
                          e.target.value
                        )
                      }
                      placeholder="Generated Date"
                    />

                  </div>

                </div>

                {/* Page Number */}

                <label className="flex items-center gap-2 cursor-pointer">

                  <input
                    type="checkbox"
                    checked={config.footer.showPageNumber}
                    onChange={e =>
                      updateFooter(
                        'showPageNumber',
                        e.target.checked
                      )
                    }
                    className="h-4 w-4 text-indigo-600 rounded"
                  />

                  <span className="text-sm text-slate-700">
                    Show page number
                  </span>

                </label>

              </>
            )}

          </div>
        </div>


        {/* ============================================================
            PREVIEW
        ============================================================ */}

        <div className="bg-white rounded-xl border border-slate-200">

          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">

            <Eye className="h-4 w-4 text-indigo-500" />

            <div>
              <h2 className="font-semibold text-slate-800">
                Preview
              </h2>

              <p className="text-xs text-slate-400">
                Preview of the report header and footer.
              </p>
            </div>

          </div>

          <div className="p-8 bg-slate-100">

            <div className="bg-white shadow-sm max-w-3xl mx-auto min-h-[400px] p-8">

              {/* Preview Header */}

              {config.header.enabled && (
                <div className="border-b border-slate-200 pb-4 mb-6">

                  <div
                    className="flex"
                    style={{
                      justifyContent:
                        config.header.logoPosition === 'left'
                          ? 'flex-start'
                          : config.header.logoPosition === 'center'
                          ? 'center'
                          : 'flex-end',
                    }}
                  >

                    {config.header.logo && (
                      <img
                        src={config.header.logo}
                        alt=""
                        className="h-12 max-w-[160px] object-contain"
                      />
                    )}

                  </div>

                  <div className="text-center mt-3">

                    {config.header.companyName && (
                      <div className="font-bold text-lg text-slate-800">
                        {config.header.companyName}
                      </div>
                    )}

                    {config.header.reportTitle && (
                      <div className="font-semibold text-base text-slate-700">
                        {config.header.reportTitle}
                      </div>
                    )}

                    {config.header.subtitle && (
                      <div className="text-xs text-slate-500">
                        {config.header.subtitle}
                      </div>
                    )}

                  </div>

                </div>
              )}

              {/* Fake Report Content */}

              <div className="py-16 text-center text-xs text-slate-300">
                Report Data
              </div>

              {/* Preview Footer */}

              {config.footer.enabled && (
                <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-[10px] text-slate-500">

                  <span>
                    {config.footer.left}
                  </span>

                  <span>
                    {config.footer.center}
                  </span>

                  <span>
                    {config.footer.right}

                    {config.footer.showPageNumber && (
                      <>
                        {config.footer.right ? ' • ' : ''}
                        Page 1
                      </>
                    )}
                  </span>

                </div>
              )}

            </div>

          </div>

        </div>

      </div>

    </div>
  )
}