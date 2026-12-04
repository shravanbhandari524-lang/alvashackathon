const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
const SCRIPT_TIMEOUT_MS = 10000;

let scriptLoadPromise = null;

export function loadRazorpayScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay Checkout requires a browser environment."));
  }

  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_URL}"]`);
    if (existing) {
      existing.remove();
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;

    const timer = setTimeout(() => {
      scriptLoadPromise = null;
      reject(new Error("Timed out loading Razorpay Checkout script."));
    }, SCRIPT_TIMEOUT_MS);

    script.onload = () => {
      clearTimeout(timer);
      if (window.Razorpay) {
        resolve(window.Razorpay);
      } else {
        scriptLoadPromise = null;
        reject(new Error("Razorpay Checkout script loaded but window.Razorpay is unavailable."));
      }
    };

    script.onerror = () => {
      clearTimeout(timer);
      scriptLoadPromise = null;
      reject(new Error("Failed to load Razorpay Checkout script."));
    };

    document.body.appendChild(script);
  });

  return scriptLoadPromise;
}
