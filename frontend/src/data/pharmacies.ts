export type PharmacyType = "online_retail_chain" | "online_pharmacy";

export type DeliveryAvailabilityType = "nationwide_express" | "city_delivery";

export type PharmacyServiceType =
  | "prescription_verification"
  | "online_rx_upload"
  | "pharmacist_consultation"
  | "home_delivery";

export type PharmacyRecord = {
  id: string;
  name: string;
  website: string;
  phone: string;
  email: string | null;
  deliveryCoverage: string;
  prescriptionVerification: boolean;
  prescriptionServiceNote: string;
  lastVerifiedDate: string;
  cities: string[];
  areasByCity: Record<string, string[]>;
  pharmacyType: PharmacyType;
  deliveryAvailability: DeliveryAvailabilityType;
  services: PharmacyServiceType[];
};

export const VERIFIED_PHARMACIES: PharmacyRecord[] = [
  {
    id: "dawaai",
    name: "Dawaai",
    website: "https://dawaai.pk",
    phone: "(021) 111-329-224",
    email: "pharmacy@dawaai.pk",
    deliveryCoverage:
      "Nationwide delivery across Pakistan with express options in select areas (including Karachi).",
    prescriptionVerification: true,
    prescriptionServiceNote:
      "Online prescription upload and pharmacist verification available for prescription-only medicines.",
    lastVerifiedDate: "2026-12-25",
    cities: ["Karachi", "Nationwide (Pakistan)"],
    areasByCity: {
      Karachi: ["Select Express Delivery Areas"],
      "Nationwide (Pakistan)": ["Serviceable Zones (Confirm on Website)"],
    },
    pharmacyType: "online_pharmacy",
    deliveryAvailability: "nationwide_express",
    services: [
      "prescription_verification",
      "online_rx_upload",
      "home_delivery",
    ],
  },
  {
    id: "dvago",
    name: "DVAGO",
    website: "https://www.dvago.pk",
    phone: "021-111-382-466",
    email: "support@dvago.pk",
    deliveryCoverage:
      "Express delivery in major cities (including Karachi, Lahore, Hyderabad, Multan) and nationwide delivery across Pakistan.",
    prescriptionVerification: true,
    prescriptionServiceNote:
      "Pharmacist review and prescription verification available on the official website for prescription-only medicines.",
    lastVerifiedDate: "2026-12-25",
    cities: [
      "Karachi",
      "Lahore",
      "Hyderabad",
      "Multan",
      "Nationwide (Pakistan)",
    ],
    areasByCity: {
      Karachi: ["Select Express Delivery Areas"],
      Lahore: ["Select Express Delivery Areas"],
      Hyderabad: ["Select Express Delivery Areas"],
      Multan: ["Select Express Delivery Areas"],
      "Nationwide (Pakistan)": ["Serviceable Zones (Confirm on Website)"],
    },
    pharmacyType: "online_retail_chain",
    deliveryAvailability: "nationwide_express",
    services: [
      "prescription_verification",
      "pharmacist_consultation",
      "home_delivery",
    ],
  },
  {
    id: "servaid",
    name: "Servaid Pharmacy",
    website: "https://www.servaid.com.pk",
    phone: "042-111-62-63-64",
    email: null,
    deliveryCoverage:
      "Express delivery in Lahore and nationwide delivery across Pakistan.",
    prescriptionVerification: true,
    prescriptionServiceNote:
      "Prescription verification available via the official website and pharmacy helpline (published 8:00 AM – 11:59 PM).",
    lastVerifiedDate: "2026-12-25",
    cities: ["Lahore", "Nationwide (Pakistan)"],
    areasByCity: {
      Lahore: ["Select Express Delivery Areas"],
      "Nationwide (Pakistan)": ["Serviceable Zones (Confirm on Website)"],
    },
    pharmacyType: "online_retail_chain",
    deliveryAvailability: "nationwide_express",
    services: [
      "prescription_verification",
      "home_delivery",
    ],
  },
  {
    id: "pharmaplus",
    name: "Fazal Din's Pharma Plus",
    website: "https://www.pharmaplus.com.pk",
    phone: "+92-42-36437894-95",
    email: "administrator@fazaldins.org",
    deliveryCoverage:
      "Home delivery services available across Lahore and select locations in Pakistan (confirm coverage by branch).",
    prescriptionVerification: true,
    prescriptionServiceNote:
      "Pharmacist guidance and prescription verification available via official website and inquiry line (0326-8325810).",
    lastVerifiedDate: "2026-12-25",
    cities: ["Lahore"],
    areasByCity: {
      Lahore: ["Citywide Delivery Areas (Confirm by Branch)"],
    },
    pharmacyType: "online_retail_chain",
    deliveryAvailability: "city_delivery",
    services: [
      "prescription_verification",
      "pharmacist_consultation",
      "home_delivery",
    ],
  },
  {
    id: "clinix",
    name: "Clinix Pharmacy",
    website: "https://clinix.pk",
    phone: "0333-4324746",
    email: null,
    deliveryCoverage:
      "Online ordering and doorstep delivery across Lahore and serviceable areas (confirm delivery zone on official website).",
    prescriptionVerification: true,
    prescriptionServiceNote:
      "Online prescription upload and pharmacist verification available for prescription-only medicines.",
    lastVerifiedDate: "2026-12-25",
    cities: ["Lahore"],
    areasByCity: {
      Lahore: ["Serviceable Zones (Confirm on Website)"],
    },
    pharmacyType: "online_retail_chain",
    deliveryAvailability: "city_delivery",
    services: [
      "prescription_verification",
      "online_rx_upload",
      "home_delivery",
    ],
  },
];
