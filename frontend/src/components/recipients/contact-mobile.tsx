"use client";

import { useState } from "react";
import { PhoneInput } from "@/components/ui/phone-input";
import { splitPhone } from "@/lib/phone";
import { MOBILE_OK, mobileProblem } from "./wizard/wizard-types";

/** What is wrong with a contact's number, else "". Empty is fine: the number is optional. */
export function contactMobileProblem(value: string): string {
  if (!value.trim()) return "";
  if (splitPhone(value).country) return mobileProblem(value); // the same rules as a recipient's own number
  return MOBILE_OK.test(value) ? "" : "Enter a valid mobile number."; // a pasted country that is not in the list
}

/** The contact's mobile box, with its error shown underneath once the person leaves it. */
export function ContactMobile({ id, value, onChange }: { id?: string; value: string; onChange: (value: string) => void }) {
  const [left, setLeft] = useState(false);
  const problem = left ? contactMobileProblem(value) : "";
  return <div onFocus={() => setLeft(false)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setLeft(true); }}>
    <PhoneInput id={id} value={value} onChange={onChange} invalid={!!problem} />
    {problem && <p role="alert" className="mt-1.5 text-sm text-rose-600">{problem}</p>}
  </div>;
}
