// "Write it myself": a starter story built in the browser with no AI at all.
// Used when the AI is off, over its limits or unavailable, and as a choice
// for anyone who'd rather write every word.

import { OCCASIONS, LIMITS, cleanText } from './rules.js';

const SCENERY = {
  birthday: ['cozy-home', 'park', 'party'],
  promotion: ['classroom', 'office', 'city'],
  retirement: ['office', 'road-trip', 'beach'],
  graduation: ['classroom', 'park', 'stage'],
  anniversary: ['city', 'cozy-home', 'night-sky'],
  'thank-you': ['garden', 'kitchen', 'cozy-home'],
  'new-baby': ['cozy-home', 'garden', 'night-sky'],
  holiday: ['cozy-home', 'kitchen', 'night-sky'],
  'just-because': ['park', 'city', 'garden']
};

export function templateStory(details) {
  const name = cleanText(details.recipientName, LIMITS.nameMax) || 'our hero';
  const occasion = OCCASIONS.find((o) => o.id === details.occasion) || OCCASIONS[OCCASIONS.length - 1];
  const places = SCENERY[occasion.id] || SCENERY['just-because'];
  const moments = (details.moments || []).map((m) => cleanText(m, LIMITS.momentMax)).filter(Boolean);
  const scenes = [{ heading: 'Once upon a time', text: `There was someone named ${name}.`, scenery: places[0], props: ['⭐'] }];
  moments.forEach((m, i) => scenes.push({ heading: `Remember when`, text: cleanText(m, LIMITS.sceneTextMax), scenery: places[(i + 1) % places.length], props: [] }));
  while (scenes.length < 2) scenes.push({ heading: 'Write this scene', text: 'Tell a favorite memory here.', scenery: places[1], props: [] });
  scenes.push({ heading: 'And today', text: `It's time to celebrate ${name}.`, scenery: places[2], props: ['🎉'] });
  return {
    title: cleanText(`For ${name}`, LIMITS.titleMax),
    scenes,
    finale: {
      buttonLabel: occasion.finaleLabel,
      message: details.fromName ? `With love from ${cleanText(details.fromName, LIMITS.nameMax)}.` : `Write your closing message here.`
    }
  };
}
