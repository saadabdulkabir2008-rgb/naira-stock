// A candlestick chart drawn as SVG: no chart library to load, and it looks the same
// everywhere. It only draws the prices it is given; it never fetches or invents data.
import type { PricePoint } from "../lib/types";

interface Props {
  prices: PricePoint[];
  width?: number;
  height?: number;
  /** How many of the most recent points to draw. */
  points?: number;
  label?: string;
}

const UP = "#16866d";
const DOWN = "#a52c2c";
const GRID = "#e6eaf3";
const TEXT = "#68748a";

export function CandleChart({ prices, width = 760, height = 340, points = 90, label = "Price chart" }: Props) {
  const data = prices.slice(-points);
  if (data.length === 0) {
    return <div className="chart-card chart-card--empty" style={{ width, height }}>No prices to draw for this period.</div>;
  }
  const pad = { top: 16, right: 64, bottom: 30, left: 10 };
  const lows = data.map((point) => point.low ?? point.close);
  const highs = data.map((point) => point.high ?? point.close);
  const min = Math.min(...lows);
  const max = Math.max(...highs);
  const span = max - min || Math.abs(max) || 1;
  const y = (value: number) => pad.top + (1 - (value - (min - span * 0.05)) / (span * 1.1)) * (height - pad.top - pad.bottom);
  const step = (width - pad.left - pad.right) / data.length;
  const candle = Math.max(1.5, Math.min(14, step * 0.62));
  const x = (index: number) => pad.left + step * index + step / 2;

  const ticks = 5;
  const gridLines = Array.from({ length: ticks + 1 }, (_, index) => {
    const value = min - span * 0.05 + (span * 1.1 * index) / ticks;
    return { value, yPos: y(value) };
  });
  const fmt = (value: number) => {
    const digits = Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 10 ? 2 : 3;
    return value.toLocaleString("en-NG", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };
  const labelIndex = [0, Math.floor((data.length - 1) / 2), data.length - 1];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="chart" role="img" aria-label={`${label}: ${data.length} periods from ${data[0].date} to ${data[data.length - 1].date}`}>
      {gridLines.map((line, index) => (
        <g key={index}>
          <line x1={pad.left} x2={width - pad.right} y1={line.yPos} y2={line.yPos} stroke={GRID} strokeWidth={1} />
          <text x={width - pad.right + 8} y={line.yPos + 4} fontSize={11} fill={TEXT}>{fmt(line.value)}</text>
        </g>
      ))}
      {data.map((point, index) => {
        const open = point.open ?? point.close;
        const close = point.close;
        const high = point.high ?? Math.max(open, close);
        const low = point.low ?? Math.min(open, close);
        const colour = close >= open ? UP : DOWN;
        const top = y(Math.max(open, close));
        const bodyHeight = Math.max(1.5, Math.abs(y(open) - y(close)));
        return (
          <g key={`${point.date}-${index}`}>
            <line x1={x(index)} x2={x(index)} y1={y(high)} y2={y(low)} stroke={colour} strokeWidth={1} />
            <rect x={x(index) - candle / 2} y={top} width={candle} height={bodyHeight} fill={colour} rx={0.5} />
            <title>{`${point.date}: open ${fmt(open)}, high ${fmt(high)}, low ${fmt(low)}, close ${fmt(close)}`}</title>
          </g>
        );
      })}
      {labelIndex.map((index, position) => (
        <text key={position} x={x(index)} y={height - 8} fontSize={11} fill={TEXT} textAnchor={position === 0 ? "start" : position === 2 ? "end" : "middle"}>{data[index].date}</text>
      ))}
    </svg>
  );
}
