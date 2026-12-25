export type HospitalType = "public" | "private" | "charitable";

export type HospitalRecord = {
  id: string;
  name: string;
  type: HospitalType;
  city: string;
  area: string;
  address: string;
  departments: string[];
  specialties: string[];
  services: string[];
  website: string;
  appointmentUrl: string;
  doctorsDirectoryUrl: string;
  phone: string;
  appointmentPhone?: string;
  emergencyPhone: string;
  emergencyInfo: string;
  operatingHours: string;
  lastVerifiedDate: string;
};

export const LAST_VERIFIED_DATE = "2026-12-24";

export function getGoogleMapsUrl(name: string, address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${name}, ${address}`
  )}`;
}

export const VERIFIED_HOSPITALS: HospitalRecord[] = [
  {
    id: "akuh-karachi",
    name: "Aga Khan University Hospital (AKUH)",
    type: "private",
    city: "Karachi",
    area: "Stadium Road",
    address: "Stadium Road, P.O. Box 3500, Karachi 74800",
    departments: [
      "Cardiology",
      "Internal Medicine",
      "Paediatrics",
      "Surgery",
      "Obstetrics & Gynaecology",
      "Oncology",
      "Neurology",
      "Emergency Medicine",
    ],
    specialties: [
      "Cardiology",
      "Interventional Cardiology",
      "Paediatric Cardiology",
      "General Paediatrics",
      "Internal Medicine",
      "Oncology",
      "Neurology",
      "Emergency Care",
    ],
    services: [
      "24/7 Emergency",
      "Outpatient Clinics",
      "Diagnostics & Lab",
      "Inpatient Care",
      "Pharmacy",
    ],
    website: "https://hospitals.aku.edu",
    appointmentUrl:
      "https://hospitals.aku.edu/pakistan/patient-services/Pages/appointments.aspx",
    doctorsDirectoryUrl:
      "https://hospitals.aku.edu/pakistan/AboutUs/FindADoctor",
    phone: "+92 21 111 911 911",
    emergencyPhone: "+92 21 3486 1090",
    emergencyInfo:
      "24/7 Emergency Care (+92 21 3486 1090 / 1091). Drug & Poison Info: +92 21 3486 1504.",
    operatingHours:
      "24/7 Emergency & Inpatient. Outpatient clinic timings vary by department — confirm via official portal.",
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "lnh-karachi",
    name: "Liaquat National Hospital (LNH)",
    type: "private",
    city: "Karachi",
    area: "Stadium Road",
    address: "National Stadium Road, Karachi 74800",
    departments: [
      "Cardiology",
      "Internal Medicine",
      "Orthopaedic Surgery",
      "General Surgery",
      "Paediatrics",
      "Accident & Emergency",
    ],
    specialties: [
      "Cardiology",
      "Internal Medicine",
      "Orthopaedics",
      "General Surgery",
      "Paediatrics",
      "Emergency Care",
    ],
    services: [
      "24/7 Emergency",
      "Outpatient Clinics",
      "Diagnostics & Lab",
      "Inpatient Care",
    ],
    website: "https://www.lnh.edu.pk",
    appointmentUrl: "https://www.lnh.edu.pk",
    doctorsDirectoryUrl: "https://www.lnh.edu.pk",
    phone: "(021) 111-456-456",
    appointmentPhone: "(021) 34413010",
    emergencyPhone: "021-34412745",
    emergencyInfo:
      "24/7 Accident & Emergency (021-34412745 / 021-34412760).",
    operatingHours:
      "24/7 Emergency. Confirm outpatient clinic schedules via official website or appointment desk.",
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "indus-karachi",
    name: "Indus Hospital & Health Network (IHHN)",
    type: "charitable",
    city: "Karachi",
    area: "Korangi Crossing",
    address:
      "Plot C-76, Sector 31/5, Opposite Darussalam Society, Korangi Crossing, Karachi 75190",
    departments: [
      "Internal Medicine",
      "Paediatrics",
      "General Surgery",
      "Cardiology",
      "Infectious Diseases",
      "Emergency Medicine",
    ],
    specialties: [
      "Internal Medicine",
      "General Paediatrics",
      "General Surgery",
      "Cardiology",
      "Infectious Diseases",
      "Emergency Care",
    ],
    services: [
      "24/7 Emergency",
      "Free-of-Cost Care",
      "Outpatient Clinics",
      "Diagnostics & Lab",
      "Inpatient Care",
    ],
    website: "https://indushealthnetwork.org",
    appointmentUrl: "https://indushealthnetwork.org",
    doctorsDirectoryUrl: "https://indushealthnetwork.org",
    phone: "(021) 111-111-880",
    emergencyPhone: "(021) 111-111-880",
    emergencyInfo:
      "24/7 Adult & Paediatric Emergency services (free of cost).",
    operatingHours:
      "24/7 Emergency. Confirm OPD registration hours via official website or UAN.",
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "south-city-karachi",
    name: "South City Hospital",
    type: "private",
    city: "Karachi",
    area: "Clifton",
    address: "St-1, Shahrah-e-Firdousi, Block-3, Clifton, Karachi",
    departments: [
      "Internal Medicine",
      "Cardiology",
      "Orthopaedics",
      "Obstetrics & Gynaecology",
      "Paediatrics",
      "Emergency & Trauma",
    ],
    specialties: [
      "Internal Medicine",
      "Cardiology",
      "Orthopaedics",
      "Obstetrics & Gynaecology",
      "General Paediatrics",
      "Emergency Care",
    ],
    services: [
      "24/7 Emergency",
      "Outpatient Clinics",
      "Diagnostics & Lab",
      "Inpatient Care",
    ],
    website: "https://southcityhospital.org",
    appointmentUrl: "https://southcityhospital.org",
    doctorsDirectoryUrl: "https://southcityhospital.org",
    phone: "+92 21 111 724 000",
    emergencyPhone: "+92 21 111 724 000",
    emergencyInfo: "24/7 Emergency & Trauma department.",
    operatingHours:
      "24/7 Emergency. Confirm specialist clinic hours directly with the hospital.",
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "ziauddin-clifton-karachi",
    name: "Dr. Ziauddin Hospital (Clifton Campus)",
    type: "private",
    city: "Karachi",
    area: "Clifton",
    address: "ST-4/B, Shahrah-e-Ghalib, Block-6, Scheme 5, Clifton, Karachi",
    departments: [
      "Internal Medicine",
      "Cardiology",
      "General Surgery",
      "Paediatrics",
      "Obstetrics & Gynaecology",
      "Accident & Emergency",
    ],
    specialties: [
      "Internal Medicine",
      "Cardiology",
      "General Surgery",
      "General Paediatrics",
      "Obstetrics & Gynaecology",
      "Emergency Care",
    ],
    services: [
      "24/7 Emergency",
      "Outpatient Clinics",
      "Diagnostics & Lab",
      "Inpatient Care",
    ],
    website: "https://www.ziauddinhospital.com",
    appointmentUrl: "https://www.ziauddinhospital.com",
    doctorsDirectoryUrl: "https://www.ziauddinhospital.com",
    phone: "021-111-942-942",
    emergencyPhone: "021-111-942-942",
    emergencyInfo:
      "24/7 Accident & Emergency across Karachi campuses (Clifton, North Nazimabad, Boat Basin, Keamari).",
    operatingHours:
      "24/7 Emergency. Outpatient hours vary by consultant — confirm via official website or UAN.",
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "jpmc-karachi",
    name: "Jinnah Postgraduate Medical Centre (JPMC)",
    type: "public",
    city: "Karachi",
    area: "Cantonment / Saddar",
    address: "Rafiqui Shaheed Road, Karachi Cantonment, Karachi 75510",
    departments: [
      "Accident & Emergency",
      "Internal Medicine",
      "General Surgery",
      "Neurology",
      "Cardiology",
      "Obstetrics & Gynaecology",
    ],
    specialties: [
      "Emergency Care",
      "Internal Medicine",
      "General Surgery",
      "Neurology",
      "Cardiology",
      "Obstetrics & Gynaecology",
    ],
    services: [
      "24/7 Emergency",
      "Public Tertiary Care",
      "Outpatient Clinics",
      "Inpatient Care",
    ],
    website: "https://www.jpmc.edu.pk",
    appointmentUrl: "https://www.jpmc.edu.pk",
    doctorsDirectoryUrl: "https://www.jpmc.edu.pk",
    phone: "+92-21-99201300",
    emergencyPhone: "+92-21-99201300",
    emergencyInfo:
      "24/7 Accident & Emergency department (public tertiary hospital).",
    operatingHours:
      "24/7 Emergency. Public OPD hours must be confirmed directly with JPMC.",
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "shifa-islamabad",
    name: "Shifa International Hospital",
    type: "private",
    city: "Islamabad",
    area: "Sector H-8/4",
    address: "Pitras Bukhari Road, Sector H-8/4, Islamabad",
    departments: [
      "Cardiology",
      "Internal Medicine",
      "Neurology",
      "Oncology",
      "Orthopaedics",
      "Paediatrics",
      "Emergency Medicine",
    ],
    specialties: [
      "Cardiology",
      "Internal Medicine",
      "Neurology",
      "Oncology",
      "Orthopaedics",
      "General Paediatrics",
      "Emergency Care",
    ],
    services: [
      "24/7 Emergency",
      "Outpatient Clinics",
      "Diagnostics & Lab",
      "Inpatient Care",
    ],
    website: "https://www.shifa.com.pk",
    appointmentUrl: "https://www.shifa.com.pk",
    doctorsDirectoryUrl: "https://www.shifa.com.pk",
    phone: "+92-51-8464646",
    emergencyPhone: "1133",
    emergencyInfo: "24/7 Emergency Care (Emergency Helpline: 1133).",
    operatingHours:
      "24/7 Emergency. Confirm outpatient clinic timings on official website.",
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "skmch-lahore",
    name: "Shaukat Khanum Memorial Cancer Hospital & Research Centre",
    type: "charitable",
    city: "Lahore",
    area: "Johar Town",
    address: "7-A, Block R-3, M.A. Johar Town, Lahore 54000",
    departments: [
      "Medical Oncology",
      "Surgical Oncology",
      "Radiation Oncology",
      "Internal Medicine",
      "Palliative Care",
      "Pathology & Diagnostics",
    ],
    specialties: ["Oncology", "Internal Medicine", "Diagnostics"],
    services: [
      "24/7 Emergency",
      "Oncology Specialist Care",
      "Diagnostics & Lab",
      "Inpatient Care",
    ],
    website: "https://shaukatkhanum.org.pk",
    appointmentUrl: "https://shaukatkhanum.org.pk",
    doctorsDirectoryUrl: "https://shaukatkhanum.org.pk",
    phone: "+92-42-35905000",
    emergencyPhone: "0800-11555",
    emergencyInfo:
      "24/7 Cancer-related acute evaluation & emergency care. UAN: 111-155-555 | Toll-Free: 0800-11555.",
    operatingHours:
      "24/7 acute oncology emergency; outpatient appointments arranged via official channels.",
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
];
