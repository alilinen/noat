export interface PrivacySection {
  title: string;
  paragraphs: string[];
  links?: { label: string; href: string }[];
}
export interface PrivacyNotice {
  updated: string;
  introduction: string;
  sections: PrivacySection[];
}

// Deployment-specific policy text can replace this module without changing the page.
export const privacy: PrivacyNotice = {
  updated: '28 November 2026',
  introduction: 'This page explains how the self-hosted Noat app handles data. The person running this installation is responsible for its hosting, access and any additional privacy notice.',
  sections: [
    { title: 'On your device', paragraphs: [
      'Your currency lists, amounts, calculator entries and display preferences are saved in your browser. Downloaded rates, charts and app files are cached so Noat can open quickly and work offline.',
      'The app does not send conversion amounts or calculator entries to the server. Clearing this site’s browser storage removes your local setup and downloaded data.'
    ] },
    { title: 'On this server', paragraphs: [
      'The server stores shared exchange rates and index history. Requests for rates and charts can contain currency codes and time ranges. Your network address and request information are also visible to the server and any proxy used by the operator.',
      'The self-hosted app has no sign-in or account sync. It does not include advertising or analytics trackers. The operator may configure separate access controls or server logs; ask them about access, retention and backups.'
    ] },
    { title: 'Data providers', paragraphs: [
      'The backend collects market data using the operator’s provider configuration. Visitors read stored data from this installation. Currency providers are not sent your amounts or calculator entries.',
      'Opening an external source link takes you to that provider’s website, where its own privacy policy applies.'
    ] },
    { title: 'Questions and requests', paragraphs: [
      'Contact the operator of this installation about any personal information they hold, or to request access, correction or deletion. Their legal responsibilities and contact details depend on who operates the service and where it is hosted.'
    ] }
  ]
};
