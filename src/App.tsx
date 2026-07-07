import { type ChangeEvent, useEffect, useMemo, useState } from "react";
import { jsPDF } from "jspdf";

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const CM_TO_MM = 10;
const SCALE_STORAGE_KEY = "imprimir-a-medida-scale";

type FitMode = "height" | "width";
type PdfImageFormat = "JPEG" | "PNG";

type Position =
  | "center"
  | "top-left"
  | "top-center"
  | "top-right"
  | "middle-left"
  | "middle-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

type UploadedImage = {
  dataUrl: string;
  mimeType: string;
  pixelWidth: number;
  pixelHeight: number;
};

type Placement = {
  x: number;
  y: number;
};

const positions: Array<{ value: Position; label: string }> = [
  { value: "center", label: "Centro" },
  { value: "top-left", label: "Arriba izquierda" },
  { value: "top-center", label: "Arriba centro" },
  { value: "top-right", label: "Arriba derecha" },
  { value: "middle-left", label: "Centro izquierda" },
  { value: "middle-right", label: "Centro derecha" },
  { value: "bottom-left", label: "Abajo izquierda" },
  { value: "bottom-center", label: "Abajo centro" },
  { value: "bottom-right", label: "Abajo derecha" },
];

const copyOptions = [1, 2, 4, 6, 8, 10, 12];

function parseDecimal(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return null;

  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function formatCm(value: number): string {
  return value.toLocaleString("es-ES", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getImageFormat(mimeType: string): PdfImageFormat | null {
  if (mimeType === "image/png") return "PNG";
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") return "JPEG";
  return null;
}

function calculateSinglePlacement(
  position: Position,
  widthMm: number,
  heightMm: number,
  marginMm: number,
): Placement {
  const centerX = (A4_WIDTH_MM - widthMm) / 2;
  const centerY = (A4_HEIGHT_MM - heightMm) / 2;
  const rightX = A4_WIDTH_MM - widthMm - marginMm;
  const bottomY = A4_HEIGHT_MM - heightMm - marginMm;

  switch (position) {
    case "top-left":
      return { x: marginMm, y: marginMm };
    case "top-center":
      return { x: centerX, y: marginMm };
    case "top-right":
      return { x: rightX, y: marginMm };
    case "middle-left":
      return { x: marginMm, y: centerY };
    case "middle-right":
      return { x: rightX, y: centerY };
    case "bottom-left":
      return { x: marginMm, y: bottomY };
    case "bottom-center":
      return { x: centerX, y: bottomY };
    case "bottom-right":
      return { x: rightX, y: bottomY };
    case "center":
    default:
      return { x: centerX, y: centerY };
  }
}

function calculateCopyPlacements(
  copies: number,
  widthMm: number,
  heightMm: number,
  marginMm: number,
): Placement[] | null {
  const availableWidth = A4_WIDTH_MM - marginMm * 2;
  const availableHeight = A4_HEIGHT_MM - marginMm * 2;

  if (availableWidth <= 0 || availableHeight <= 0) return null;

  let bestGrid: { columns: number; rows: number; score: number } | null = null;
  const pageRatio = availableWidth / availableHeight;

  for (let columns = 1; columns <= copies; columns += 1) {
    const rows = Math.ceil(copies / columns);
    const cellWidth = availableWidth / columns;
    const cellHeight = availableHeight / rows;

    if (widthMm <= cellWidth && heightMm <= cellHeight) {
      const gridRatio = columns / rows;
      const balanceScore = Math.abs(gridRatio - pageRatio);
      const roomyScore = (cellWidth - widthMm + cellHeight - heightMm) / 1000;
      const score = balanceScore - roomyScore;

      if (!bestGrid || score < bestGrid.score) {
        bestGrid = { columns, rows, score };
      }
    }
  }

  if (!bestGrid) return null;

  const cellWidth = availableWidth / bestGrid.columns;
  const cellHeight = availableHeight / bestGrid.rows;
  const placements: Placement[] = [];

  for (let index = 0; index < copies; index += 1) {
    const row = Math.floor(index / bestGrid.columns);
    const column = index % bestGrid.columns;
    const remainingInRow = copies - row * bestGrid.columns;
    const itemsInRow = Math.min(bestGrid.columns, remainingInRow);
    const rowOffset = ((bestGrid.columns - itemsInRow) * cellWidth) / 2;

    placements.push({
      x: marginMm + rowOffset + column * cellWidth + (cellWidth - widthMm) / 2,
      y: marginMm + row * cellHeight + (cellHeight - heightMm) / 2,
    });
  }

  return placements;
}

function drawCalibrationSheet(pdf: jsPDF, scaleFactor: number): void {
  const squareSizeMm = 50 * scaleFactor;
  const lineSizeMm = 100 * scaleFactor;
  const startX = 35;
  const startY = 54;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text("Hoja de calibración", 20, 25);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  const text =
    "Imprime esta hoja al 100%. Mide el cuadrado. Si no mide 5 cm exactos, ajusta la escala de impresión en la app.";
  pdf.text(pdf.splitTextToSize(text, 170), 20, 34);

  pdf.setDrawColor(25, 25, 25);
  pdf.setLineWidth(0.4);
  pdf.rect(startX, startY, squareSizeMm, squareSizeMm);

  pdf.setFontSize(10);
  pdf.text("Cuadrado 5 cm x 5 cm", startX, startY + squareSizeMm + 8);

  const horizontalY = startY + squareSizeMm + 34;
  pdf.line(startX, horizontalY, startX + lineSizeMm, horizontalY);
  pdf.text("Línea horizontal 10 cm", startX, horizontalY + 8);

  const verticalX = startX + 130;
  pdf.line(verticalX, startY, verticalX, startY + lineSizeMm);
  pdf.text("Línea vertical 10 cm", verticalX - 22, startY + lineSizeMm + 8);

  pdf.setFontSize(10);
  pdf.text(`Escala usada: ${Math.round(scaleFactor * 10000) / 100}%`, 20, 276);
}

function openPdf(pdf: jsPDF, fileName: string): void {
  const blob = pdf.output("blob");
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, "_blank", "noopener,noreferrer");

  if (!opened) {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function readImageFile(file: File): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const image = new Image();

      image.onerror = () => reject(new Error("No se pudo abrir la imagen."));
      image.onload = () => {
        resolve({
          dataUrl,
          mimeType: file.type,
          pixelWidth: image.naturalWidth,
          pixelHeight: image.naturalHeight,
        });
      };
      image.src = dataUrl;
    };

    reader.readAsDataURL(file);
  });
}

async function getPdfImageSource(
  uploadedImage: UploadedImage,
): Promise<{ dataUrl: string; format: PdfImageFormat }> {
  const nativeFormat = getImageFormat(uploadedImage.mimeType);
  if (nativeFormat) {
    return { dataUrl: uploadedImage.dataUrl, format: nativeFormat };
  }

  // WEBP y formatos dudosos se convierten a JPEG para evitar problemas en jsPDF.
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error("No se pudo preparar la imagen para PDF."));
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;

      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("No se pudo convertir la imagen."));
        return;
      }

      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      resolve({ dataUrl: canvas.toDataURL("image/jpeg", 0.95), format: "JPEG" });
    };
    image.src = uploadedImage.dataUrl;
  });
}

function App() {
  const [uploadedImage, setUploadedImage] = useState<UploadedImage | null>(null);
  const [fitMode, setFitMode] = useState<FitMode>("height");
  const [sizeCmInput, setSizeCmInput] = useState("4");
  const [marginCmInput, setMarginCmInput] = useState("1");
  const [position, setPosition] = useState<Position>("center");
  const [copies, setCopies] = useState(1);
  const [scaleInput, setScaleInput] = useState(() => {
    return localStorage.getItem(SCALE_STORAGE_KEY) ?? "100";
  });
  const [message, setMessage] = useState<{ type: "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    localStorage.setItem(SCALE_STORAGE_KEY, scaleInput);
  }, [scaleInput]);

  const calculated = useMemo(() => {
    const sizeCm = parseDecimal(sizeCmInput);
    const marginCm = parseDecimal(marginCmInput);
    const scalePercent = parseDecimal(scaleInput);

    if (!uploadedImage || !sizeCm || sizeCm <= 0 || !scalePercent || scalePercent <= 0) {
      return null;
    }

    const aspectRatio = uploadedImage.pixelWidth / uploadedImage.pixelHeight;
    const scaleFactor = scalePercent / 100;
    const baseWidthCm = fitMode === "width" ? sizeCm : sizeCm * aspectRatio;
    const baseHeightCm = fitMode === "height" ? sizeCm : sizeCm / aspectRatio;
    const widthCm = baseWidthCm * scaleFactor;
    const heightCm = baseHeightCm * scaleFactor;
    const margin = marginCm && marginCm > 0 ? marginCm : 0;

    return {
      widthCm,
      heightCm,
      widthMm: widthCm * CM_TO_MM,
      heightMm: heightCm * CM_TO_MM,
      marginMm: margin * CM_TO_MM,
      scaleFactor,
    };
  }, [fitMode, marginCmInput, scaleInput, sizeCmInput, uploadedImage]);

  const fitWarning = useMemo(() => {
    if (!calculated) return null;

    const availableWidth = A4_WIDTH_MM - calculated.marginMm * 2;
    const availableHeight = A4_HEIGHT_MM - calculated.marginMm * 2;

    if (availableWidth <= 0 || availableHeight <= 0) {
      return "El margen es demasiado grande para un folio A4.";
    }

    if (calculated.widthMm > availableWidth || calculated.heightMm > availableHeight) {
      return "La imagen no cabe en A4 con ese tamaño y ese margen.";
    }

    if (
      copies > 1 &&
      !calculateCopyPlacements(copies, calculated.widthMm, calculated.heightMm, calculated.marginMm)
    ) {
      return "Con este tamaño no caben tantas copias en un A4.";
    }

    return null;
  }, [calculated, copies]);

  async function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setMessage(null);

    if (!file) return;

    const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!supportedTypes.includes(file.type)) {
      setUploadedImage(null);
      setMessage({ type: "error", text: "Elige una imagen JPG, PNG o WEBP." });
      return;
    }

    try {
      const image = await readImageFile(file);
      setUploadedImage(image);
    } catch (error) {
      setUploadedImage(null);
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "No se pudo cargar la imagen.",
      });
    }
  }

  function validateBeforePdf(): boolean {
    setMessage(null);

    if (!uploadedImage) {
      setMessage({ type: "error", text: "Primero sube una imagen." });
      return false;
    }

    const sizeCm = parseDecimal(sizeCmInput);
    if (!sizeCm || sizeCm <= 0) {
      setMessage({ type: "error", text: "Escribe un tamaño mayor que 0 cm." });
      return false;
    }

    const marginCm = parseDecimal(marginCmInput);
    if (marginCm === null || marginCm < 0) {
      setMessage({ type: "error", text: "El margen debe ser 0 cm o mayor." });
      return false;
    }

    const scalePercent = parseDecimal(scaleInput);
    if (!scalePercent || scalePercent <= 0) {
      setMessage({ type: "error", text: "La escala debe ser mayor que 0%." });
      return false;
    }

    if (!calculated) {
      setMessage({ type: "error", text: "Revisa los datos antes de generar el PDF." });
      return false;
    }

    if (fitWarning) {
      setMessage({ type: "error", text: fitWarning });
      return false;
    }

    return true;
  }

  async function handleGeneratePdf() {
    if (!validateBeforePdf() || !uploadedImage || !calculated) return;

    try {
      const { dataUrl, format } = await getPdfImageSource(uploadedImage);
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const placements =
        copies === 1
          ? [
              calculateSinglePlacement(
                position,
                calculated.widthMm,
                calculated.heightMm,
                calculated.marginMm,
              ),
            ]
          : calculateCopyPlacements(
              copies,
              calculated.widthMm,
              calculated.heightMm,
              calculated.marginMm,
            );

      if (!placements) {
        setMessage({ type: "error", text: "Con este tamaño no caben tantas copias en un A4." });
        return;
      }

      placements.forEach((placement) => {
        pdf.addImage(
          dataUrl,
          format,
          placement.x,
          placement.y,
          calculated.widthMm,
          calculated.heightMm,
        );
      });

      openPdf(pdf, "imprimir-a-medida.pdf");
      setMessage({ type: "info", text: "PDF generado. Si no se abre, revisa las descargas." });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "No se pudo generar el PDF.",
      });
    }
  }

  function handleGenerateCalibrationSheet() {
    const scalePercent = parseDecimal(scaleInput);

    if (!scalePercent || scalePercent <= 0) {
      setMessage({ type: "error", text: "La escala debe ser mayor que 0%." });
      return;
    }

    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    drawCalibrationSheet(pdf, scalePercent / 100);
    openPdf(pdf, "hoja-calibracion.pdf");
    setMessage({ type: "info", text: "Hoja de calibración generada." });
  }

  return (
    <main className="app-shell">
      <section className="app-card" aria-labelledby="app-title">
        <header className="app-header">
          <p className="eyebrow">PDF A4 para imprimir</p>
          <h1 id="app-title">Imprimir a medida</h1>
          <p className="intro">Sube una imagen, elige los centímetros y genera tu folio.</p>
        </header>

        <div className="step-block">
          <label className="field-label" htmlFor="image-input">
            1. Elige una imagen
          </label>
          <input
            id="image-input"
            className="file-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleImageChange}
          />

          {uploadedImage ? (
            <div className="preview-box">
              <img src={uploadedImage.dataUrl} alt="Previsualización" />
              <p>
                Imagen cargada: {uploadedImage.pixelWidth} x {uploadedImage.pixelHeight} px
              </p>
            </div>
          ) : (
            <p className="hint">Formatos aceptados: JPG, PNG y WEBP.</p>
          )}
        </div>

        <div className="step-block">
          <span className="field-label">2. Tamaño exacto</span>
          <div className="choice-row" role="group" aria-label="Elegir medida fija">
            <button
              className={fitMode === "height" ? "choice-button active" : "choice-button"}
              type="button"
              onClick={() => setFitMode("height")}
            >
              Fijar alto
            </button>
            <button
              className={fitMode === "width" ? "choice-button active" : "choice-button"}
              type="button"
              onClick={() => setFitMode("width")}
            >
              Fijar ancho
            </button>
          </div>

          <label className="small-label" htmlFor="size-input">
            Centímetros
          </label>
          <input
            id="size-input"
            className="text-input"
            inputMode="decimal"
            value={sizeCmInput}
            onChange={(event) => setSizeCmInput(event.target.value)}
            placeholder="4"
          />

          <div className="result-box" aria-live="polite">
            {calculated ? (
              <>
                Resultado: {formatCm(calculated.heightCm)} cm alto x{" "}
                {formatCm(calculated.widthCm)} cm ancho
              </>
            ) : (
              <>Resultado: sube una imagen y escribe una medida.</>
            )}
          </div>
        </div>

        <div className="step-block">
          <label className="field-label" htmlFor="position-select">
            3. Posicion en el folio
          </label>
          <select
            id="position-select"
            className="select-input"
            value={position}
            onChange={(event) => setPosition(event.target.value as Position)}
            disabled={copies > 1}
          >
            {positions.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          {copies > 1 && (
            <p className="hint">Con varias copias, la app las reparte automáticamente.</p>
          )}

          <label className="small-label" htmlFor="margin-input">
            Margen en cm
          </label>
          <input
            id="margin-input"
            className="text-input"
            inputMode="decimal"
            value={marginCmInput}
            onChange={(event) => setMarginCmInput(event.target.value)}
            placeholder="1"
          />
        </div>

        <div className="step-block">
          <label className="field-label" htmlFor="copies-select">
            4. Copias en la hoja
          </label>
          <select
            id="copies-select"
            className="select-input"
            value={copies}
            onChange={(event) => setCopies(Number(event.target.value))}
          >
            {copyOptions.map((option) => (
              <option key={option} value={option}>
                {option} {option === 1 ? "copia" : "copias"}
              </option>
            ))}
          </select>
        </div>

        <details className="calibration-box">
          <summary>Calibración</summary>
          <p>Si al imprimir 4 cm salen 3,9 cm, sube un poco la escala.</p>
          <label className="small-label" htmlFor="scale-input">
            Escala de impresión (%)
          </label>
          <input
            id="scale-input"
            className="text-input"
            inputMode="decimal"
            value={scaleInput}
            onChange={(event) => setScaleInput(event.target.value)}
            placeholder="100"
          />
        </details>

        {fitWarning && <div className="message error">{fitWarning}</div>}
        {message && <div className={`message ${message.type}`}>{message.text}</div>}

        <div className="actions">
          <button className="primary-button" type="button" onClick={handleGeneratePdf}>
            Generar PDF A4
          </button>
          <button className="secondary-button" type="button" onClick={handleGenerateCalibrationSheet}>
            Generar hoja de calibración
          </button>
        </div>
      </section>
    </main>
  );
}

export default App;
