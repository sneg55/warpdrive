"use client";
import { useReportWebVitals } from "next/web-vitals";
import { capture } from "./capture";
import { isTelemetryFreePath } from "./telemetryConfig";

interface WebVitalMetric {
  name: string;
  value: number;
  id: string;
  rating: string;
  navigationType: string;
}

export function WebVitalsReporter(): null {
  useReportWebVitals((metric: WebVitalMetric) => {
    if (isTelemetryFreePath(window.location.pathname)) return;
    capture("web_vital", {
      metric: metric.name,
      value: metric.value,
      id: metric.id,
      rating: metric.rating,
      navigationType: metric.navigationType,
    });
  });
  return null;
}
