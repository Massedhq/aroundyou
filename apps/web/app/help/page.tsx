import { SiteNav } from "@/components/Nav";
export const metadata = { title: "Help" };
const faqs: Array<[string, string]> = [
  ["Why can't the website share my location?", "Browsers only provide location while the page is open and in front. Install the Android or iOS app for background sharing."],
  ["Who can see my location?", "Only people in a circle you joined, and only when your sharing for that circle is on. You can choose precise, approximate (about 1 km), or paused, and set it to expire."],
  ["Is police reporting live tracking?", "No. Police reports are short-lived community observations. They are not verified and are not connected to law enforcement."],
  ["Is the traffic live?", "Route times use typical road speeds. Construction and closure data come from public DOT feeds where available. We don't show live traffic speeds unless a licensed source is connected."],
  ["Do I need a subscription for my cameras?", "Not from us. Cameras that support ONVIF/RTSP can record to your own computer or NAS through the Home Bridge. Some brands only allow access through their own cloud."],
  ["Does SOS call 911?", "No. SOS alerts your circle and emergency contacts, and gives you a one-tap button to call your local emergency number yourself."],
];
export default function Page() {
  return (
    <>
      <SiteNav />
      <main id="main" className="container" style={{ paddingBottom: 40 }}>
        <h1>Help & support</h1>
        {faqs.map(([q, a]) => <details key={q} className="card" style={{ marginBottom: 12 }}><summary style={{ fontWeight: 600, cursor: "pointer" }}>{q}</summary><p>{a}</p></details>)}
        <SupportForm />
      </main>
    </>
  );
}
import { SupportForm } from "@/components/SupportForm";
