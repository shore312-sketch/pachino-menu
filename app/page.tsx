"use client";

import { CSSProperties, useEffect, useRef, useState } from "react";

type MenuItem = {
  set_label: string;
  dishes: string;
  price: string;
  note: string;
  limit_note: string;
};

type TakeoutItem = {
  name: string;
  price: string;
};

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

// 定食ごとのテーマ色（A=紺、B=金、C=緑…）
const SET_COLORS = ["#24466e", "#9c7c22", "#4d6b3c", "#8a3b45", "#4a4a72"];

function todayLabel() {
  const now = new Date();
  return {
    md: `${now.getMonth() + 1}月${now.getDate()}日`,
    wd: `（${WEEKDAYS[now.getDay()]}曜日）`,
  };
}

// "2000" → "2,000"（数字以外が混ざっていたらそのまま表示）
function formatPrice(price: string) {
  const digits = price.replace(/[,，\s]/g, "");
  return /^\d+$/.test(digits) ? Number(digits).toLocaleString("ja-JP") : price;
}

// 丸バッジ内で「限定」の後で改行して収まりよく見せる
function LimitBadgeText({ text }: { text: string }) {
  const m = text.match(/^限定(.+)$/);
  if (!m) return <>{text}</>;
  return (
    <>
      限定
      <br />
      {m[1]}
    </>
  );
}

export default function MenuDisplay() {
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [takeout, setTakeout] = useState<TakeoutItem[]>([]);
  const [takeoutNote, setTakeoutNote] = useState("");
  const [date, setDate] = useState({ md: "", wd: "" });

  const sheetRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [imaging, setImaging] = useState(false);

  // 内容量（定食の数・料理の行数）に応じて全体を自動縮小し、
  // 何品でも必ず1枚に収める（営業時間まで見切れない）
  // ストーリー画像の書き出し中は、上下のセーフゾーンを除いた範囲いっぱいに拡大する
  function fit() {
    const sheet = sheetRef.current;
    const frame = frameRef.current;
    if (!sheet || !frame) return;
    const sw = sheet.clientWidth;
    const sh = sheet.clientHeight;

    if (!sheet.classList.contains("is-story")) {
      frame.style.width = "";
      frame.style.top = "";
      frame.style.transform = "translate(-50%, -50%) scale(1)";
      const fh = frame.offsetHeight;
      const scale = fh > sh ? sh / fh : 1;
      frame.style.transform = `translate(-50%, -50%) scale(${scale})`;
      return;
    }

    // ストーリー：上（アカウント名）と下（返信欄）を避けた範囲に、幅いっぱいで収まる倍率を探す。
    // 枠の幅を「シート幅÷倍率」にしてから倍率をかけるので、拡大しても横ははみ出さない。
    const safeTop = sh * 0.1;
    const safeBottom = sh * 0.12;
    const availH = sh - safeTop - safeBottom;
    let s = 1;
    for (let i = 0; i < 8; i++) {
      frame.style.width = `${sw / s}px`;
      frame.style.transform = "translate(-50%, -50%) scale(1)";
      const next = Math.min(1.6, availH / frame.offsetHeight);
      if (Math.abs(next - s) < 0.002) {
        s = next;
        break;
      }
      s = next;
    }
    frame.style.width = `${sw / s}px`;
    frame.style.top = `${safeTop + availH / 2}px`;
    frame.style.transform = `translate(-50%, -50%) scale(${s})`;
  }

  // インスタのストーリー用（1080×1920px・9:16）のPNGを作る。
  // 画面のA4表示を一時的にストーリー比率へ切り替えて書き出し、すぐ元に戻す。
  // PC（Chrome/Edge）: 保存先を選ぶ「名前を付けて保存」画面
  // スマホ: 共有メニュー（インスタ・LINE・写真に保存など）
  // それ以外: 通常のダウンロード
  async function saveImage() {
    const sheet = sheetRef.current;
    if (!sheet || imaging) return;

    const d = new Date();
    const name = `pachino-story-${d.getMonth() + 1}-${d.getDate()}.png`;

    // 保存先の選択画面はクリック直後に開く必要がある（画像作成後だとブラウザに拒否される）
    type SavePicker = (opts: {
      suggestedName: string;
      types: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<{
      createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }>;
    }>;
    const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
    const isMobile = window.matchMedia("(pointer: coarse)").matches;
    let fileHandle: Awaited<ReturnType<SavePicker>> | null = null;
    if (picker && !isMobile) {
      try {
        fileHandle = await picker({
          suggestedName: name,
          types: [{ description: "PNG画像", accept: { "image/png": [".png"] } }],
        });
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // 保存をキャンセルした
        fileHandle = null; // 開けなかった場合は通常のダウンロードにする
      }
    }

    setImaging(true);
    sheet.classList.add("is-story");
    try {
      fit();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const { toBlob } = await import("html-to-image");
      const opts = {
        // 出力をぴったり1080×1920pxにする（SVGで描くので拡大してもぼやけない）
        canvasWidth: 1080,
        canvasHeight: 1920,
        pixelRatio: 1,
        backgroundColor: "#fdfdfa",
        cacheBust: true,
      };
      // iPhoneのSafariは1回目にフォントが反映されないことがあるため2回描画する
      await toBlob(sheet, opts);
      const blob = await toBlob(sheet, opts);
      if (!blob) throw new Error("no image");

      sheet.classList.remove("is-story");
      fit();

      // PC：選んだ場所へ保存
      if (fileHandle) {
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return;
      }

      // スマホ：共有メニュー
      const file = new File([blob], name, { type: "image/png" });
      if (isMobile && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "本日の昼御膳" });
          return;
        } catch (e) {
          if ((e as Error).name === "AbortError") return; // 共有をキャンセルした
          // 共有できなかった場合は下のダウンロードに切り替える
        }
      }

      // それ以外：通常のダウンロード
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      alert("画像の作成に失敗しました。もう一度お試しください。");
    } finally {
      sheet.classList.remove("is-story");
      fit();
      setImaging(false);
    }
  }

  useEffect(() => {
    fit();
    // フォント読込・画像等の反映後にもう一度合わせる
    const t = setTimeout(fit, 300);
    const ro = new ResizeObserver(fit);
    if (sheetRef.current) ro.observe(sheetRef.current);
    window.addEventListener("resize", fit);
    return () => {
      clearTimeout(t);
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [menu, takeout, takeoutNote, date]);

  async function fetchMenu() {
    try {
      const [menuRes, takeoutRes] = await Promise.all([
        fetch("/api/menu", { cache: "no-store" }),
        fetch("/api/takeout", { cache: "no-store" }),
      ]);
      if (menuRes.ok) setMenu(await menuRes.json());
      if (takeoutRes.ok) {
        const data: { items: TakeoutItem[]; note: string } = await takeoutRes.json();
        setTakeout(data.items ?? []);
        setTakeoutNote(data.note ?? "");
      }
    } catch {
      // ネットワークエラー時はそのまま表示維持
    }
    // 日付はサーバーとタイムゾーンがずれるため、クライアント側で取得後に反映する
    setDate(todayLabel());
  }

  useEffect(() => {
    Promise.resolve().then(fetchMenu);
    // 1分ごとに最新メニューを取得（日付もあわせて更新）
    const id = setInterval(fetchMenu, 60_000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="paper-wrap">
      <div className="tool-bar">
        <button
          className="tool-btn tool-btn-main"
          onClick={saveImage}
          disabled={imaging}
          aria-label="インスタのストーリー用画像を保存・共有"
        >
          {imaging ? "作成中…" : "ストーリー画像"}
        </button>
        <button
          className="tool-btn"
          onClick={() => window.print()}
          aria-label="この御品書きをA4で印刷"
        >
          印刷
        </button>
      </div>

      <div className="sheet" ref={sheetRef}>
        <div className="h-frame" ref={frameRef}>
          <header className="h-head">
            <p className="h-brand">
              ぱちーの<span className="h-brand-sub">〜地の食と水〜</span>
            </p>
            <div className="h-titlerow">
              <h1 className="h-title">本日の昼御膳</h1>
              <p className="h-date">
                <span className="h-date-md">{date.md}</span>
                <span className="h-date-wd">{date.wd}</span>
              </p>
            </div>
          </header>

          <div className="h-cards">
            {menu.map((item, i) => (
              <section
                className="hcard"
                key={item.set_label}
                style={{ "--set-color": SET_COLORS[i % SET_COLORS.length] } as CSSProperties}
              >
                <div className="hcard-head">
                  <span className="hcard-letter">{item.set_label}</span>
                  <span className="hcard-teishoku">定食</span>
                  {item.note && <span className="hcard-sub">{item.note}</span>}
                </div>
                {item.limit_note && (
                  <p className="hcard-limit">
                    <LimitBadgeText text={item.limit_note} />
                  </p>
                )}
                <div className="hcard-body">
                  <ul className="hcard-dishes">
                    {item.dishes
                      .split(/\r?\n/)
                      .filter((line) => line.trim() !== "")
                      .map((dish, j) => (
                        <li key={j}>{dish}</li>
                      ))}
                  </ul>
                  <p className="hcard-price">
                    <span className="hcard-price-num">{formatPrice(item.price)}</span>円
                  </p>
                </div>
              </section>
            ))}

            {takeout.length > 0 && (
              <section className="hcard tk-card">
                <div className="hcard-head">
                  <span className="tk-heading">テイクアウト</span>
                  {takeoutNote && <span className="tk-note">{takeoutNote}</span>}
                </div>
                <ul className="tk-grid">
                  {takeout.map((t, j) => (
                    <li className="tk-item" key={j}>
                      <span className="tk-name">{t.name}</span>
                      <span className="tk-leader" aria-hidden="true" />
                      {t.price && (
                        <span className="tk-price">{formatPrice(t.price)}円</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {menu.length === 0 && takeout.length === 0 && (
              <p className="h-empty">準備中です</p>
            )}
          </div>

          <footer className="h-foot">
            <span className="h-foot-lunch">ランチ</span>
            <span className="h-foot-time">11:30〜14:00</span>
            <span className="h-foot-lo">（L.o 13:10）</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
