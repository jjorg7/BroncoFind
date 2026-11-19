import { RekognitionClient, DetectLabelsCommand, DetectModerationLabelsCommand } from '@aws-sdk/client-rekognition';
const client = new RekognitionClient({});
export const handler = async (event) => {
  try {
    const input = JSON.parse(event.body || '{}');
    if (!input.imageBase64) return response(400, { error: 'imageBase64 is required' });
    const image = { Bytes: Buffer.from(input.imageBase64.replace(/^data:image\/[^;]+;base64,/, ''), 'base64') };
    const [labels, moderation] = await Promise.all([
      client.send(new DetectLabelsCommand({ Image:image, MaxLabels:10, MinConfidence:70, Features:['GENERAL_LABELS','IMAGE_PROPERTIES'], Settings:{ImageProperties:{MaxDominantColors:3}} })),
      client.send(new DetectModerationLabelsCommand({ Image:image, MinConfidence:70 }))
    ]);
    return response(200, { labels:(labels.Labels || []).map(label => label.Name), dominantColor:labels.ImageProperties?.DominantColors?.[0]?.SimplifiedColor || null, moderation:moderation.ModerationLabels?.length ? 'Review required: potentially unsafe image content detected.' : 'No unsafe content detected.' });
  } catch (error) { console.error(error); return response(500, { error:'Image analysis failed' }); }
};
function response(statusCode, body) { return { statusCode, headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST,OPTIONS'}, body:JSON.stringify(body) }; }
