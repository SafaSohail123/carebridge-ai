import { LAST_VERIFIED_DATE } from "./hospitals";

export type DoctorRecord = {
  id: string;
  name: string;
  specialty: string;
  role: string;
  qualifications: string | null;
  hospitalId: string;
  city: string;
  clinicLocation: string;
  publishedDays: string | null;
  publishedTimings: string | null;
  publishedFee: string | null;
  officialProfileUrl: string;
  appointmentUrl: string;
  contactPhone: string;
  lastVerifiedDate: string;
};

const AKUH_FIND_A_DOCTOR =
  "https://hospitals.aku.edu/pakistan/AboutUs/FindADoctor";
const AKUH_APPOINTMENTS =
  "https://hospitals.aku.edu/pakistan/patient-services/Pages/appointments.aspx";
const AKUH_PHONE = "+92 21 111 911 911";

export const VERIFIED_DOCTORS: DoctorRecord[] = [
  {
    id: "dr-zainab-samad",
    name: "Dr. Zainab Samad",
    specialty: "Cardiology",
    role: "Professor & Chair, Department of Medicine",
    qualifications:
      "MBBS (AKU), MHS Clinical Research (Duke University, USA), Diplomate ABIM (Cardiovascular Diseases), Diplomate NBE (Adult Echocardiography)",
    hospitalId: "akuh-karachi",
    city: "Karachi",
    clinicLocation: "AKUH Main Campus, Stadium Road, Karachi",
    publishedDays: null,
    publishedTimings: null,
    publishedFee: null,
    officialProfileUrl: AKUH_FIND_A_DOCTOR,
    appointmentUrl: AKUH_APPOINTMENTS,
    contactPhone: AKUH_PHONE,
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "dr-javed-majid-tai",
    name: "Dr. Javed Majid Tai",
    specialty: "Interventional Cardiology",
    role: "Clinical Associate Professor",
    qualifications:
      "MBBS (Dow Medical College), FCPS (Medicine), FCPS (Cardiology), Diplomate American Board of Echocardiography, Fellowship in Interventional Cardiology (AKU)",
    hospitalId: "akuh-karachi",
    city: "Karachi",
    clinicLocation: "AKUH Main Campus & Clifton Medical Services (CMS), Karachi",
    publishedDays: null,
    publishedTimings: null,
    publishedFee: null,
    officialProfileUrl: AKUH_FIND_A_DOCTOR,
    appointmentUrl: AKUH_APPOINTMENTS,
    contactPhone: AKUH_PHONE,
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "dr-saleem-akhtar",
    name: "Dr. Saleem Akhtar",
    specialty: "Paediatric Cardiology",
    role: "Associate Professor",
    qualifications:
      "MBBS, MCPS (Paediatrics), FCPS (Paediatrics), FCPS (Paediatric Cardiology), Paediatric Cardiology Fellowship Certificate (PCHC)",
    hospitalId: "akuh-karachi",
    city: "Karachi",
    clinicLocation: "AKUH Main Campus, Stadium Road, Karachi",
    publishedDays: null,
    publishedTimings: null,
    publishedFee: null,
    officialProfileUrl: AKUH_FIND_A_DOCTOR,
    appointmentUrl: AKUH_APPOINTMENTS,
    contactPhone: AKUH_PHONE,
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "dr-abdul-baqi",
    name: "Dr. Abdul Baqi",
    specialty: "Interventional Cardiology",
    role: "Consultant Cardiologist",
    qualifications: null,
    hospitalId: "akuh-karachi",
    city: "Karachi",
    clinicLocation: "AKUH Main Campus, Stadium Road, Karachi",
    publishedDays: null,
    publishedTimings: null,
    publishedFee: null,
    officialProfileUrl: AKUH_FIND_A_DOCTOR,
    appointmentUrl: AKUH_APPOINTMENTS,
    contactPhone: AKUH_PHONE,
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
  {
    id: "dr-abdul-rehman-siyal",
    name: "Dr. Abdul Rehman Siyal",
    specialty: "General Paediatrics",
    role: "Consultant Paediatrician",
    qualifications: null,
    hospitalId: "akuh-karachi",
    city: "Karachi",
    clinicLocation: "AKUH Main Campus, Stadium Road, Karachi",
    publishedDays: null,
    publishedTimings: null,
    publishedFee: null,
    officialProfileUrl: AKUH_FIND_A_DOCTOR,
    appointmentUrl: AKUH_APPOINTMENTS,
    contactPhone: AKUH_PHONE,
    lastVerifiedDate: LAST_VERIFIED_DATE,
  },
];

export function getDoctorsByHospitalId(hospitalId: string): DoctorRecord[] {
  return VERIFIED_DOCTORS.filter((doc) => doc.hospitalId === hospitalId);
}
