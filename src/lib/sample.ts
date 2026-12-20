import type { ClaimInput } from "./rules";
import type { LetterDetails } from "./letters";

/** The festive-season judge demo: Lagos to Abuja, cancelled on the day, airline's own fault. */
export const SAMPLE_INPUT: ClaimInput = {
  scope: "domestic",
  disruption: "cancellation",
  cause: "unknown", // the SMS said "operational reasons"
  currency: "NGN",
  fare: "105500",
  noticeMinutes: 2 * 60,
  choice: "refund",
  rerouteLateMinutes: null,
  delayMinutes: 0,
  bagLateMinutes: 0,
  bagFee: "",
};

export const SAMPLE_DETAILS: Omit<LetterDetails, "today"> = {
  passengerName: "Adaeze Okafor",
  airline: "Sample Air",
  flightNumber: "XX 123",
  flightDate: "20 December 2026",
  from: "Lagos (LOS)",
  to: "Abuja (ABV)",
  bookingRef: "ABC123",
};
