"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import {
  indianPincodePattern,
  type DeliveryEstimate,
} from "@/lib/shipping/delivery-estimate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type LookupResult = DeliveryEstimate | { status: "loading" | "invalid" };

export default function DeliveryEstimateLookup({
  pincode: addressPincode,
}: {
  pincode?: string;
}) {
  const id = useId();
  const request = useRef<AbortController | null>(null);
  const [input, setInput] = useState("");
  const [result, setResult] = useState<LookupResult>();
  const productPage = addressPincode === undefined;
  const pincode = (addressPincode ?? input).trim();
  const loading = result?.status === "loading";

  useEffect(() => {
    return () => request.current?.abort();
  }, []);

  async function check() {
    request.current?.abort();
    if (!indianPincodePattern.test(pincode)) {
      setResult({ status: "invalid" });
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setResult({ status: "loading" });

    let requestId: string | null = null;
    let httpStatus: number | undefined;
    try {
      const response = await fetch(
        `/api/delivery-estimate/?pincode=${pincode}`,
        {
          signal: controller.signal,
          headers: { "X-Delivery-Estimate-Source": productPage ? "pdp" : "checkout" },
        },
      );
      requestId = response.headers.get("X-Request-ID");
      httpStatus = response.status;
      if (!response.ok) throw new Error("Estimate unavailable");
      const result: DeliveryEstimate = await response.json();
      if (result.status === "unavailable") {
        console.warn("Delivery estimate unavailable", { requestId, httpStatus });
      }
      if (!controller.signal.aborted) setResult(result);
    } catch {
      if (!controller.signal.aborted) {
        console.error("Delivery estimate request failed", { requestId, httpStatus });
        setResult({ status: "unavailable" });
      }
    }
  }

  const messages = {
    loading: "Checking delivery…",
    invalid: "Enter a valid six-digit Indian pincode.",
    unserviceable: "No courier was found for this pincode.",
    unavailable:
      "Delivery estimate is temporarily unavailable. Please try again.",
  };
  const status = (
    <p id={id} role="status" className="text-xs leading-relaxed text-stone-600">
      {result?.status === "estimated" ? (
        <>
          <strong className="font-medium text-primary">
            Estimated delivery in {result.days + 12}{" "}
            {result.days === 1 ? "day" : "days"} after dispatch.
          </strong>{" "}
          Atelier preparation time is additional.
        </>
      ) : (
        result && messages[result.status]
      )}
    </p>
  );

  if (!productPage) {
    return (
      <div className="space-y-2 sm:col-span-2">
        <button
          type="button"
          onClick={() => void check()}
          disabled={loading}
          className="text-xs font-medium text-primary underline underline-offset-4 disabled:opacity-60"
        >
          Check delivery estimate
        </button>
        {status}
      </div>
    );
  }

  return (
    <form
      className="space-y-3 border border-[#eaddce] bg-[#fdfbf7] p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!loading) void check();
      }}
    >
      <label
        htmlFor={`${id}-pincode`}
        className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary"
      >
        <MapPin size={15} aria-hidden="true" />
        Check delivery
      </label>
      <div className="flex gap-2">
        <Input
          id={`${id}-pincode`}
          autoComplete="postal-code"
          inputMode="numeric"
          maxLength={6}
          placeholder="Enter pincode"
          aria-describedby={id}
          aria-invalid={result?.status === "invalid"}
          className="h-10 min-w-0 flex-1 rounded-none bg-white"
          value={input}
          onChange={(event) => {
            request.current?.abort();
            setInput(event.target.value);
            setResult(undefined);
          }}
        />
        <Button
          type="submit"
          disabled={loading}
          className="h-10 rounded-none px-4 text-xs uppercase tracking-widest"
        >
          Check
        </Button>
      </div>
      {status}
    </form>
  );
}
