export function createSpeechInput({ onPartial, onFinal, onError }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    return {
      supported: false,
      start() {},
      stop() {},
    };
  }

  const recognition = new Recognition();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.continuous = true;
  let listening = false;
  let finalText = "";

  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const piece = event.results[i][0]?.transcript || "";
      if (event.results[i].isFinal) finalText += piece;
      else interim += piece;
    }
    onPartial?.(`${finalText} ${interim}`.trim());
  };
  recognition.onerror = (event) => {
    listening = false;
    if (event.error === "aborted" || event.error === "no-speech") return;
    onError?.(event.error || "speech");
  };
  recognition.onend = () => {
    if (!listening) return;
    try {
      recognition.start();
    } catch {
      listening = false;
    }
  };

  return {
    supported: true,
    start() {
      finalText = "";
      listening = true;
      try {
        recognition.start();
      } catch {
        // start() throws if recognition is already running.
      }
    },
    stop() {
      listening = false;
      const text = finalText.trim();
      finalText = "";
      try {
        recognition.stop();
      } catch {
        // Already stopped.
      }
      if (text) onFinal?.(text);
    },
  };
}
