import {flowView} from './flow-curves.mjs';

export const flowTop = -144;
export const flowHeight = flowView.height - flowTop;

export const flowFades = [[0, 1], [.79, 1], [.91, .24], [.965, 0], [1, 0]];

export const flowStyles = {
  "Dark": {
    "ground": "#000000",
    "opaqueEnd": 0.1573512852191925,
    "paint": {
      "edge": "#2565BA",
      "body": "#79A9EA",
      "bright": "#E8F4FF",
      "accent": "#F27931",
      "glow": "#FFF0D7"
    },
    "coolOpacity": 1
  },
  "Light": {
    "ground": "#FFFFFF",
    "opaqueEnd": 0.22101826965808868,
    "paint": {
      "edge": "#62788F",
      "body": "#4F6884",
      "bright": "#374F6B",
      "accent": "#EB6A20",
      "glow": "#FA9454"
    },
    "coolOpacity": 1.1
  }
};
