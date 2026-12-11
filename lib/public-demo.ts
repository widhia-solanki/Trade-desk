export const publicDemoEnabled = () => process.env.VERCEL === "1" || process.env.PUBLIC_DEMO === "1";
