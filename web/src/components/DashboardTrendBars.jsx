import { useRef } from 'react';
import {
  METRIC_OPTIONS,
  bucketMetricValue,
  formatBucketRangeLabel,
  formatMetricValue,
} from '../lib/dashboardTrendMetrics';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function metricBarTone(chartMetric, bucket, active) {
  if (chartMetric === 'errors') {
    return active ? 'bg-rose-500' : 'bg-rose-500/35 group-hover:bg-rose-500';
  }
  if (chartMetric === 'latency' && (bucket.avgTtft || 0) >= 1200) {
    return active ? 'bg-amber-500' : 'bg-amber-500/45 group-hover:bg-amber-500';
  }
  return active ? 'bg-brand' : 'bg-brand/20 group-hover:bg-brand';
}

function TrendBucketButton({
  active, ariaText, barRef, bucket, chartMetric, heightPct, idx, isErrorMetric,
  onBlur, onFocus, onKeyDown, onMouseEnter, onMouseLeave, onClick, showErrCap, tabIndex, val,
}) {
  return (
    <button
      ref={barRef}
      type="button"
      aria-label={ariaText}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      tabIndex={tabIndex}
      onClick={onClick}
      onKeyDown={onKeyDown}
      className={`relative flex-1 h-full min-w-0 px-0.5 flex flex-col justify-end items-center group cursor-pointer rounded-xs ${FOCUS_RING}`}
    >
      {active && (
        <span className={`pointer-events-none absolute inset-y-0 w-px ${isErrorMetric ? 'bg-rose-500/40' : 'bg-brand/35'}`} />
      )}
      {val > 0 ? (
        <span
          data-testid={`trend-bar-${idx}`}
          style={{ height: `${heightPct}%` }}
          className={`relative w-full max-w-[18px] rounded-t-sm overflow-hidden transition-colors duration-150 ${metricBarTone(chartMetric, bucket, active)}`}
        >
          {showErrCap && <span data-testid={`trend-bar-errcap-${idx}`} className="block w-full h-0.5 bg-rose-500" />}
        </span>
      ) : (
        <span data-testid={`trend-bar-${idx}`} className="w-full max-w-[18px] h-[2px] bg-light/70" />
      )}
    </button>
  );
}

export default function TrendBucketBars({
  chartMetric, hoveredBucketIdx, isErrorMetric, isZh,
  maxMetricVal, setHoveredBucketIdx, timeBuckets, timeframe,
}) {
  const barRefs = useRef([]);
  const metricEntry = METRIC_OPTIONS.find(([id]) => id === chartMetric);
  const metricLabel = metricEntry ? (isZh ? metricEntry[1] : metricEntry[2]) : chartMetric;

  const handleBarKeyDown = (e, idx) => {
    if (e.key === 'Escape') {
      setHoveredBucketIdx(null);
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const last = timeBuckets.length - 1;
    const step = e.key === 'ArrowRight' ? 1 : -1;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? last : Math.max(0, Math.min(last, idx + step));
    setHoveredBucketIdx(next);
    barRefs.current[next]?.focus();
  };

  return (
    <div className="relative h-full w-full flex items-end">
      {timeBuckets.map((bucket, idx) => {
        const val = bucketMetricValue(bucket, chartMetric);
        const heightPct = val > 0 ? Math.min(100, (val / maxMetricVal) * 100) : 0;
        const showErrCap = (chartMetric === 'requests' || chartMetric === 'rpm') && (bucket.errors || 0) > 0 && val > 0;
        return (
          <TrendBucketButton
            key={bucket.timestamp ?? idx}
            barRef={(el) => { barRefs.current[idx] = el; }}
            active={hoveredBucketIdx === idx}
            ariaText={`${formatBucketRangeLabel(bucket, timeframe)}: ${formatMetricValue(val, chartMetric)} ${metricLabel}`}
            bucket={bucket}
            chartMetric={chartMetric}
            heightPct={heightPct}
            idx={idx}
            isErrorMetric={isErrorMetric}
            onMouseEnter={() => setHoveredBucketIdx(idx)}
            onMouseLeave={() => {
              const focused = barRefs.current.findIndex((bar) => bar?.matches(':focus-visible'));
              setHoveredBucketIdx(focused >= 0 ? focused : null);
            }}
            onFocus={() => setHoveredBucketIdx(idx)}
            onBlur={() => setHoveredBucketIdx(null)}
            tabIndex={idx === (hoveredBucketIdx ?? 0) ? 0 : -1}
            onClick={() => setHoveredBucketIdx(idx)}
            onKeyDown={(e) => handleBarKeyDown(e, idx)}
            showErrCap={showErrCap}
            val={val}
          />
        );
      })}
    </div>
  );
}
