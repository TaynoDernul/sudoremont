// Голосовой ввод ответа: распознавание речи браузера (Chrome на Android, Safari на iPhone).
// Бесплатно и без ключа, но нужен интернет — речь распознают серверы Google или Apple.

const getRecognition = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const speechSupported = !!getRecognition();

// Привести распознанную речь к записи, которую понимает рубрика: «30 процентов» → «30 %»,
// «от 30 до 40» → «30-40», «12 миллиметров» → «12 мм».
export function tidySpeech(text) {
  return String(text)
    .replace(/(\d)\s*процент[а-я]*/gi, '$1 %')
    .replace(/(\d)\s*килограмм[а-я]* на (квадратный )?сантиметр[а-я]*/gi, '$1 кгс/см²')
    .replace(/(\d)\s*миллиметр[а-я]*/gi, '$1 мм')
    .replace(/(\d)\s*сантиметр[а-я]*/gi, '$1 см')
    .replace(/(^|\s)от (\d+(?:[.,]\d+)?) до (\d+(?:[.,]\d+)?)/gi, '$1$2-$3')
    .replace(/\s+/g, ' ')
    .trim();
}

let active = null; // одна запись на всё приложение

export function stopDictation() {
  active?.stop();
}

/**
 * Запись в textarea. Одна фраза — один запуск распознавания (так надёжнее на Android,
 * где непрерывный режим дублирует текст); после паузы запись перезапускается, пока не нажмут «Стоп».
 * onState({listening, interim, error}); onText(value) — после каждой добавленной фразы.
 */
export function startDictation(textarea, onState, onText) {
  const Recognition = getRecognition();
  if (!Recognition) return null;
  stopDictation();
  let stopped = false;
  let rec = null;

  const append = (phrase) => {
    phrase = tidySpeech(phrase);
    if (!phrase) return;
    // фразы разделены паузой — ставим между ними точку, если её не надиктовали
    let cur = textarea.value.replace(/\s+$/, '');
    if (cur && !/[.!?:;,]$/.test(cur)) cur += '.';
    phrase = phrase[0].toUpperCase() + phrase.slice(1);
    textarea.value = cur ? `${cur} ${phrase}` : phrase;
    textarea.scrollTop = textarea.scrollHeight;
    onText?.(textarea.value);
  };

  const ctl = {
    stop(error = null) {
      if (stopped) return;
      stopped = true;
      try { rec?.stop(); } catch { /* уже остановлено */ }
      if (active === ctl) active = null;
      onState({ listening: false, interim: '', error });
    },
  };

  const run = () => {
    rec = new Recognition();
    rec.lang = 'ru-RU';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) append(r[0].transcript);
        else interim += r[0].transcript;
      }
      onState({ listening: true, interim, error: null });
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return; // тишина — перезапустим в onend
      ctl.stop({
        'not-allowed': 'Нет доступа к микрофону. Разрешите его для этого сайта в настройках браузера.',
        'service-not-allowed': 'Распознавание речи недоступно в этом браузере. Используйте микрофон на клавиатуре.',
        'audio-capture': 'Микрофон не найден или занят другим приложением.',
        network: 'Для распознавания речи нужен интернет.',
        'language-not-supported': 'Браузер не распознаёт русскую речь. Используйте микрофон на клавиатуре.',
      }[e.error] || `Ошибка распознавания (${e.error}).`);
    };
    rec.onend = () => {
      if (stopped) return;
      try { run(); } catch { ctl.stop(null); }
    };
    rec.start();
  };

  active = ctl;
  try { run(); } catch { ctl.stop('Не удалось включить микрофон.'); return null; }
  onState({ listening: true, interim: '', error: null });
  return ctl;
}
