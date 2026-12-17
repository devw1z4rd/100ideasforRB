/// <reference path="../pb_data/types.d.ts" />

for (const path of [
  "datasets",
  "cities",
  "air/current",
  "air/history",
  "rivers/levels",
  "water/quality",
  "emissions",
]) {
  routerAdd("GET", "/api/v1/" + path, (e) => {
    try {
      return require(`${__hooks}/lib/openData.js`).handle(e);
    } catch (error) {
      if (error.badRequest)
        return e.blob(
          400,
          "application/json",
          JSON.stringify({ error: error.message }),
        );
      throw error;
    }
  });
}
