// Wording shared by the public pages. Every statement here is one the product can
// keep: where something depends on a person's results or on the CEO's confirmation,
// the words say so.
import { Award, BarChart3, Briefcase, TrendingUp, Wallet } from "lucide-react";

export const OUTCOMES = [
  { icon: TrendingUp, title: "NGX & US stock mastery", text: "Understand how the Nigerian and US markets work, and how to analyse shares on both." },
  { icon: Wallet, title: "Live portfolio setup", text: "Open your own brokerage account and build your first live portfolio, step by step and with guidance. Your money stays with your broker: the academy never handles it." },
  { icon: BarChart3, title: "Practical market analysis", text: "Fundamental analysis, technical analysis, charting and risk management, practised on real workflows rather than just talked about." },
  { icon: Briefcase, title: "Internship & career access", text: "Top graduates may apply for the Research Analyst Internship. Places are limited and selection is competitive, so it is not guaranteed." },
  { icon: Award, title: "Verifiable certificate", text: "Issued once your capstone portfolio project is approved, with a unique number anyone can check." },
];

export const STEPS = [
  { title: "Create your student account", text: "Register with your name, email and password. Choose Cohort 2, select Standard or Premium and submit your application." },
  { title: "Confirm your payment", text: "Open Payments for the bank details. After making the transfer, submit your payment reference in the portal for the academy to review." },
  { title: "Join your live classes", text: "Open Classes twice a week to join the video classroom. Ask questions during a lesson and continue the conversation in Discussions." },
  { title: "Build your portfolio", text: "Work through lessons and assignments, submit your final portfolio and check your progress towards your certificate." },
];

export const PAYMENT_STEPS = [
  { title: "Apply and sign in", text: "Choose your cohort and package. The application takes a couple of minutes." },
  { title: "Transfer the fee", text: "Once you are signed in, the bank name, account name and account number are shown on your payments page. Pay the exact amount shown." },
  { title: "Tell us you have paid", text: "Enter the transfer reference from your bank and the name on the account you paid from." },
  { title: "We confirm your place", text: "Our finance team matches your payment against the academy's bank statement. You are enrolled as soon as it is confirmed. Uploading a receipt alone does not confirm a place." },
];

export const SAFETY_LINE = "We will never ask for your ATM PIN, your banking password or a one-time passcode. Only a reference from a transfer you have made yourself.";

