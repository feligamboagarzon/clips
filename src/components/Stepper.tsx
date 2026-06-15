"use client";

import React from "react";
import { Check } from "./icons";

interface StepperProps {
  steps: string[];
  current: number; // 0-based index
}

export function Stepper({ steps, current }: StepperProps) {
  return (
    <div className="stepper" role="list" aria-label="Pasos">
      {steps.map((label, i) => {
        const state = i < current ? "done" : i === current ? "active" : "todo";
        return (
          <React.Fragment key={label}>
            <div className={`step step--${state}`} role="listitem" aria-current={state === "active"}>
              <span className="step__index">{state === "done" ? <Check size={14} /> : i + 1}</span>
              <span className="step__label">{label}</span>
            </div>
            {i < steps.length - 1 && <span className="step__bar" aria-hidden="true" />}
          </React.Fragment>
        );
      })}
    </div>
  );
}
