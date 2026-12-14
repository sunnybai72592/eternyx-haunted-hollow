declare module "mammoth/mammoth.browser.js" {
  export function convertToHtml(input: { arrayBuffer: ArrayBuffer }): Promise<{
    value: string;
    messages: { message: string }[];
  }>;
  const mammoth: {
    convertToHtml(input: { arrayBuffer: ArrayBuffer }): Promise<{
      value: string;
      messages: { message: string }[];
    }>;
  };
  export default mammoth;
}
