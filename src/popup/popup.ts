import copyCurrentTabCookies, {
  type CopyCurrentTabCookiesErrorResult,
  type CopyCurrentTabCookiesResult
} from '../core/copyCurrentTabCookies';
import { COPY_ERROR_CODES, type CopyErrorCode } from '../core/errors';
import './popup.css';

const rawStatusArea = document.getElementById('status');
const rawCountArea = document.getElementById('count');
const rawManualCopySection = document.getElementById('manual-copy-section');
const rawManualCopyArea = document.getElementById('manual-copy');

if (!(rawStatusArea instanceof HTMLTextAreaElement)) {
  throw new Error('Popup status area is missing.');
}

if (!(rawCountArea instanceof HTMLElement)) {
  throw new Error('Popup count area is missing.');
}

if (!(rawManualCopySection instanceof HTMLElement)) {
  throw new Error('Popup manual copy section is missing.');
}

if (!(rawManualCopyArea instanceof HTMLTextAreaElement)) {
  throw new Error('Popup manual copy area is missing.');
}

const statusArea = rawStatusArea;
const countArea = rawCountArea;
const manualCopySection = rawManualCopySection;
const manualCopyArea = rawManualCopyArea;

function getErrorMessage(errorCode: CopyErrorCode): string {
  switch (errorCode) {
    case COPY_ERROR_CODES.UnsupportedPage:
      return '当前页面不支持读取 Cookie';
    case COPY_ERROR_CODES.MissingTabUrl:
      return '未获取到当前标签页 URL';
    case COPY_ERROR_CODES.ActiveTabQueryFailed:
      return '读取当前标签页失败';
    case COPY_ERROR_CODES.NoCookies:
      return '当前页面没有可复制的 Cookie';
    case COPY_ERROR_CODES.CookieReadFailed:
      return '读取 Cookie 失败';
    case COPY_ERROR_CODES.ClipboardWriteFailed:
      return '写入剪贴板失败';
  }
}

function setStatus(text: string): void {
  statusArea.value = text;
}

function setCount(count: number | string): void {
  countArea.textContent = String(count);
}

function hideManualCopy(): void {
  manualCopySection.hidden = true;
  manualCopyArea.value = '';
}

function showManualCopy(text: string): void {
  manualCopyArea.value = text;
  manualCopySection.hidden = false;
  manualCopyArea.focus();
  manualCopyArea.select();
  manualCopyArea.selectionStart = 0;
  manualCopyArea.selectionEnd = text.length;
}

function renderResult(result: CopyCurrentTabCookiesResult): void {
  const sensitiveHint = 'Cookie 含敏感信息，请勿外传。';

  if (result.status === 'success') {
    setStatus(`已复制 ${result.count} 个 Cookie。\n${sensitiveHint}`);
    setCount(result.count);
    hideManualCopy();
    return;
  }

  if (result.status === 'clipboard-failed') {
    setStatus(`读取成功，但复制失败。已生成 ${result.count} 个 Cookie，请手动复制。\n${sensitiveHint}`);
    setCount(result.count);
    showManualCopy(result.text);
    return;
  }

  const errorMessage = getErrorMessage(result.errorCode);
  setStatus(`${errorMessage}。\n${sensitiveHint}`);
  setCount('—');
  hideManualCopy();
}

setStatus('正在复制当前标签页 Cookie。\nCookie 含敏感信息，请勿外传。');
setCount('—');
hideManualCopy();

void copyCurrentTabCookies()
  .then(renderResult)
  .catch(() => {
    const fallbackResult: CopyCurrentTabCookiesErrorResult = {
      status: 'error',
      errorCode: COPY_ERROR_CODES.CookieReadFailed
    };

    renderResult(fallbackResult);
  });
