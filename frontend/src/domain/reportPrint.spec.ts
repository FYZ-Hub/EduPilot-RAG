import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  PRINT_CLEANUP_FALLBACK_MS,
  PRINT_FONT_WAIT_MS,
  cancelActivePrint,
  isPrintActive,
  printReportHtml,
} from './reportPrint'

interface ControlledWindow {
  document: Document
  focus: ReturnType<typeof vi.fn>
  print: ReturnType<typeof vi.fn>
  addEventListener: (type: string, listener: () => void) => void
  removeEventListener: (type: string, listener: () => void) => void
  dispatch: (type: string) => void
}

function settled(): Promise<void> {
  return Promise.resolve().then(() => Promise.resolve())
}

function installWindow(fontsReady?: Promise<unknown>): ControlledWindow {
  const contentDocument = document.implementation.createHTMLDocument('打印视图')
  if (fontsReady !== undefined) {
    Object.defineProperty(contentDocument, 'fonts', {
      configurable: true,
      value: { ready: fontsReady },
    })
  }

  const listeners = new Map<string, Set<() => void>>()
  const windowStub: ControlledWindow = {
    document: contentDocument,
    focus: vi.fn(),
    print: vi.fn(),
    addEventListener(type, listener) {
      const bucket = listeners.get(type) ?? new Set()
      bucket.add(listener)
      listeners.set(type, bucket)
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener)
    },
    dispatch(type) {
      for (const listener of listeners.get(type) ?? []) {
        listener()
      }
    },
  }

  vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockReturnValue(
    windowStub as unknown as Window,
  )
  return windowStub
}

function currentFrame(): HTMLIFrameElement | null {
  return document.querySelector('iframe')
}

describe('printReportHtml', () => {
  let focusTarget: HTMLButtonElement

  beforeEach(() => {
    vi.useFakeTimers()
    focusTarget = document.createElement('button')
    focusTarget.textContent = '打印 / 保存 PDF'
    document.body.appendChild(focusTarget)
    focusTarget.focus()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    document.body.replaceChildren()
    cancelActivePrint()
  })

  it('calls print once after the report is written, then restores focus and cleans up', async () => {
    const frame = installWindow()
    frame.print.mockImplementation(() => frame.dispatch('afterprint'))

    const result = printReportHtml('<h1>EduPilot RAG 学业核对报告</h1>')

    await expect(result).resolves.toBe('printed')
    expect(frame.print).toHaveBeenCalledTimes(1)
    expect(frame.document.body.textContent).toContain('EduPilot RAG 学业核对报告')
    expect(currentFrame()).toBeNull()
    expect(document.activeElement).toBe(focusTarget)
    expect(isPrintActive()).toBe(false)
  })

  it('waits for fonts, and still prints when the font promise rejects', async () => {
    const first = installWindow(Promise.reject(new Error('font offline')))
    first.print.mockImplementation(() => first.dispatch('afterprint'))

    await expect(printReportHtml('<p>报告</p>')).resolves.toBe('printed')
    expect(first.print).toHaveBeenCalledTimes(1)
    expect(currentFrame()).toBeNull()

    const second = installWindow(Promise.resolve())
    second.print.mockImplementation(() => second.dispatch('afterprint'))
    await expect(printReportHtml('<p>报告</p>')).resolves.toBe('printed')
    expect(second.print).toHaveBeenCalledTimes(1)
  })

  it('aborts and cleans up when fonts never become ready', async () => {
    const frame = installWindow(new Promise(() => undefined))

    const result = printReportHtml('<p>报告</p>')
    expect(isPrintActive()).toBe(true)

    const rejected = expect(result).rejects.toThrow('print font wait timeout')
    await vi.advanceTimersByTimeAsync(PRINT_FONT_WAIT_MS)
    await rejected

    expect(frame.print).not.toHaveBeenCalled()
    expect(currentFrame()).toBeNull()
    expect(isPrintActive()).toBe(false)
  })

  it('never prints after cancellation while fonts are still waiting', async () => {
    let resolveFonts: () => void = () => undefined
    const fonts = new Promise<void>((resolve) => {
      resolveFonts = resolve
    })
    const frame = installWindow(fonts)

    const result = printReportHtml('<p>报告</p>')
    cancelActivePrint()
    await expect(result).resolves.toBe('cancelled')
    expect(currentFrame()).toBeNull()

    resolveFonts()
    await settled()
    await vi.advanceTimersByTimeAsync(PRINT_FONT_WAIT_MS)

    expect(frame.print).not.toHaveBeenCalled()
    expect(currentFrame()).toBeNull()
  })

  it('rejects and cleans up when print throws', async () => {
    const frame = installWindow()
    frame.print.mockImplementation(() => {
      throw new Error('print blocked')
    })

    await expect(printReportHtml('<p>报告</p>')).rejects.toThrow('print blocked')
    expect(currentFrame()).toBeNull()
    expect(document.activeElement).toBe(focusTarget)
  })

  it('rejects and cleans up when the frame reports an asynchronous error', async () => {
    const fonts = new Promise<void>(() => undefined)
    const frame = installWindow(fonts)

    const result = printReportHtml('<p>报告</p>')
    if (currentFrame()) {
      frame.dispatch('error')
    }

    await expect(result).rejects.toThrow('print frame failed')
    expect(frame.print).not.toHaveBeenCalled()
    expect(currentFrame()).toBeNull()
  })

  it('falls back to cleanup when afterprint never fires', async () => {
    const frame = installWindow()
    const result = printReportHtml('<p>报告</p>')
    await settled()
    expect(frame.print).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(PRINT_CLEANUP_FALLBACK_MS)

    await expect(result).resolves.toBe('printed')
    expect(currentFrame()).toBeNull()
  })

  it('reuses the in-flight job so repeated clicks cannot create parallel prints', async () => {
    const fonts = new Promise<void>(() => undefined)
    const frame = installWindow(fonts)
    frame.print.mockImplementation(() => frame.dispatch('afterprint'))

    const first = printReportHtml('<p>报告</p>')
    const second = printReportHtml('<p>报告</p>')
    expect(second).toBe(first)

    cancelActivePrint()
    await expect(first).resolves.toBe('cancelled')
    expect(frame.print).not.toHaveBeenCalled()
  })
})
