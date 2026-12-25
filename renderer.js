const byId = (id) => document.getElementById(id);

const form = byId('form');
const urlInput = byId('url');
const wrapper = byId('wrapper');
const webview = byId('webview');
const autoHeight = byId('autoHeight');

let scale = 1;

const isLocalHost = (hostname) => (
  !hostname.includes('.')
  || /\.local(host)?$/.test(hostname)
  || /^\d+(\.\d+){3}$/.test(hostname)
);

// `localhost:3000` のような入力は、そのまま渡すと `localhost:` というスキームとして扱われ、OS がアプリを探しに行く。
const toWebUrl = (input) => {
  const text = input.trim();
  const hasScheme = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(text);
  if (hasScheme) {
    return /^https?:\/\//i.test(text) ? URL.parse(text)?.href ?? null : null;
  }
  const url = URL.parse(`http://${text}`);
  if (!url) return null;
  if (!isLocalHost(url.hostname)) url.protocol = 'https:';
  return url.href;
};

const setOpacity = (value) => {
  webview.style.opacity = value;
  byId('alpha').textContent = value;
};

const setWidth = (value) => {
  wrapper.style.width = `${value}px`;
  byId('width').value = value;
  byId('rangeWidth').value = value;
};

const setHeight = (value) => {
  webview.style.height = `${value}px`;
  byId('height').value = value;
  byId('rangeHeight').value = value;
};

const fitHeight = () => {
  if (autoHeight.checked) setHeight(wrapper.offsetHeight / scale);
};

const setScale = (value) => {
  scale = Number(value);
  webview.style.transform = `scale(${scale})`;
  byId('scale').textContent = value;
  fitHeight();
};

const onInput = (id, listener) => {
  byId(id).addEventListener('input', (event) => listener(event.currentTarget.value));
};
onInput('rangeAlpha', setOpacity);
onInput('rangeScale', setScale);
onInput('width', setWidth);
onInput('rangeWidth', setWidth);
onInput('height', setHeight);
onInput('rangeHeight', setHeight);
autoHeight.addEventListener('change', fitHeight);
window.addEventListener('resize', fitHeight);

urlInput.addEventListener('input', () => {
  urlInput.setCustomValidity('');
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  const url = toWebUrl(urlInput.value);
  if (!url) {
    urlInput.setCustomValidity('http:// か https:// の URL を入力してください');
    urlInput.reportValidity();
    return;
  }
  webview.src = url;
});
webview.addEventListener('dom-ready', () => {
  urlInput.value = webview.getURL();
});

window.mainProcess.onDisableMouseChanged((disabled) => {
  form.dataset.disable_mouse = String(disabled);
  document.body.style.borderColor = disabled ? 'black' : 'blue';
});

setWidth(window.innerWidth);
fitHeight();
webview.src = 'http://localhost:3000';
