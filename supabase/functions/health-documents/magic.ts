/** Identify the permitted formats from content, never from a file name. */
export function detectDocumentType(bytes:Uint8Array):string|null {
  const starts=(signature:number[])=>signature.every((b,i)=>bytes[i]===b);
  if(starts([0x25,0x50,0x44,0x46,0x2d])) return 'application/pdf';
  if(starts([0xff,0xd8,0xff])) return 'image/jpeg';
  if(starts([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) return 'image/png';
  if(bytes.length>=12 && starts([0x52,0x49,0x46,0x46]) && [0x57,0x45,0x42,0x50].every((b,i)=>bytes[i+8]===b)) return 'image/webp';
  return null;
}
