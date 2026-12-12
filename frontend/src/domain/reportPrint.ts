/**
 * 核对报告的浏览器打印入口（不引入 PDF 库、不联网）。
 *
 * 通过同源隐藏 iframe 写入报告 HTML，**有限**等待字体后调用 ``window.print()``；
 * 用户可在浏览器打印对话框中“另存为 PDF”。
 *
 * Promise 语义：
 * - resolve ``'printed'`` 仅表示 ``print()`` 已调用且本次打印视图已结束，
 *   **不**表示用户已经保存 PDF，也不承诺保存路径；
 * - resolve ``'cancelled'`` 仅表示打印准备阶段被主动取消，此时不会再调用 print；
 * - reject 表示字体等待超时、无法创建/写入打印视图，或 ``print()`` 抛错，
 *   临时资源均已清理，且不会再调用 print。
 */

const PRINT_FRAME_STYLE =
  'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;'

/** 字体等待上限：字体永不 ready 时中止并清理，绝不留下悬挂的 iframe 或稍后补打印。 */
export const PRINT_FONT_WAIT_MS = 3_000

/** afterprint 不可靠（部分浏览器/取消路径）时的兜底清理时间。 */
export const PRINT_CLEANUP_FALLBACK_MS = 60_000

export type PrintReportOutcome = 'printed' | 'cancelled'

interface PrintWindow {
  document: Document
  focus: () => void
  print: () => void
  addEventListener: (type: string, listener: () => void) => void
  removeEventListener: (type: string, listener: () => void) => void
}

export interface PrintReportOptions {
  /** 测试注入；默认真实 ``document``。 */
  doc?: Document
  /** 测试注入；默认全局 ``setTimeout``。 */
  schedule?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>
  /** 测试注入清理定时器；默认全局 ``clearTimeout``。 */
  cancelSchedule?: (handle: ReturnType<typeof setTimeout>) => void
  /** 字体等待上限；默认 :data:`PRINT_FONT_WAIT_MS`。 */
  fontWaitMs?: number
}

interface ActivePrintJob {
  promise: Promise<PrintReportOutcome>
  cancel: () => void
}

let activeJob: ActivePrintJob | null = null

/** 路由离开/组件卸载时调用：准备阶段立即清理；已调用 print 时只释放临时 DOM。 */
export function cancelActivePrint(): void {
  activeJob?.cancel()
}

/** 是否有打印任务正在进行；用于测试与重复点击保护。 */
export function isPrintActive(): boolean {
  return activeJob !== null
}

/**
 * 在隐藏 iframe 中打印 ``html``；重复调用会复用同一个进行中的任务，
 * 避免连续点击创建多个 iframe 或并行打印。
 */
export function printReportHtml(
  html: string,
  options: PrintReportOptions = {},
): Promise<PrintReportOutcome> {
  if (activeJob !== null) {
    return activeJob.promise
  }

  const doc = options.doc ?? document
  const schedule = options.schedule ?? setTimeout
  const cancelSchedule = options.cancelSchedule ?? clearTimeout
  const fontWaitMs = options.fontWaitMs ?? PRINT_FONT_WAIT_MS
  const previousFocus = doc.activeElement instanceof HTMLElement ? doc.activeElement : null

  let frame: HTMLIFrameElement | null = null
  let frameWindow: PrintWindow | null = null
  let fontTimer: ReturnType<typeof setTimeout> | null = null
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null
  let settled = false
  let cancelled = false
  let printInvoked = false

  let resolveJob: (outcome: PrintReportOutcome) => void = () => undefined
  let rejectJob: (error: unknown) => void = () => undefined
  const promise = new Promise<PrintReportOutcome>((resolve, reject) => {
    resolveJob = resolve
    rejectJob = reject
  })

  function removeTimer(handle: ReturnType<typeof setTimeout> | null): null {
    if (handle !== null) {
      cancelSchedule(handle)
    }
    return null
  }

  /** 幂等清理：即使 afterprint、超时与取消同时发生，也只执行一次。 */
  function release(restoreFocus: boolean): void {
    fontTimer = removeTimer(fontTimer)
    fallbackTimer = removeTimer(fallbackTimer)
    if (frameWindow) {
      frameWindow.removeEventListener('afterprint', onAfterPrint)
      frameWindow.removeEventListener('error', onFrameError)
    }
    if (frame) {
      frame.remove()
      frame = null
    }
    // 组件已卸载时 previousFocus.isConnected 为 false，绝不能把焦点抢回已移除的按钮。
    if (restoreFocus && previousFocus?.isConnected) {
      previousFocus.focus()
    }
    if (activeJob === job) {
      activeJob = null
    }
  }

  function finish(outcome: PrintReportOutcome, restoreFocus: boolean): void {
    if (settled) {
      return
    }
    settled = true
    release(restoreFocus)
    resolveJob(outcome)
  }

  function fail(error: unknown): void {
    if (settled) {
      return
    }
    settled = true
    release(false)
    rejectJob(error)
  }

  function onAfterPrint(): void {
    finish('printed', true)
  }

  function onFrameError(): void {
    fail(new Error('print frame failed'))
  }

  const job: ActivePrintJob = {
    promise,
    cancel: () => {
      if (settled) {
        return
      }
      if (printInvoked) {
        // print() 已调用：只释放临时 DOM，不把“已调用打印”改写为取消。
        finish('printed', false)
        return
      }
      cancelled = true
      finish('cancelled', false)
    },
  }
  activeJob = job

  void (async () => {
    try {
      const created = doc.createElement('iframe')
      created.setAttribute('aria-hidden', 'true')
      created.setAttribute('tabindex', '-1')
      created.setAttribute('title', '学业核对报告打印视图')
      created.style.cssText = PRINT_FRAME_STYLE
      doc.body.appendChild(created)
      frame = created

      const view = created.contentWindow as unknown as PrintWindow | null
      if (!view || !view.document) {
        throw new Error('print frame unavailable')
      }
      frameWindow = view
      const frameDocument = view.document
      frameDocument.open()
      frameDocument.write(html)
      frameDocument.close()

      view.addEventListener('afterprint', onAfterPrint)
      view.addEventListener('error', onFrameError)
      if (cancelled || settled) {
        return
      }

      const fonts = (frameDocument as Document & { fonts?: { ready?: Promise<unknown> } }).fonts
      if (fonts?.ready) {
        // 字体失败不应阻断打印；但等待必须有上限，超时即中止，绝不在字体稍后完成时补打印。
        const ready = await Promise.race([
          Promise.resolve(fonts.ready).then(
            () => true,
            () => true,
          ),
          new Promise<boolean>((resolve) => {
            fontTimer = schedule(() => resolve(false), fontWaitMs)
          }),
        ])
        fontTimer = removeTimer(fontTimer)
        if (cancelled || settled) {
          return
        }
        if (!ready) {
          fail(new Error('print font wait timeout'))
          return
        }
      }

      if (cancelled || settled) {
        return
      }
      fallbackTimer = schedule(() => finish('printed', true), PRINT_CLEANUP_FALLBACK_MS)
      printInvoked = true
      view.focus()
      view.print()
    } catch (caught) {
      fail(caught)
    }
  })()

  return promise
}
