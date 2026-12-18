/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = new Collection({
    "createRule": null,
    "deleteRule": null,
    "fields": [
      {
        "autogeneratePattern": "",
        "help": "",
        "hidden": false,
        "id": "text3208210256",
        "max": 0,
        "min": 0,
        "name": "id",
        "pattern": "^[a-z0-9]+$",
        "presentable": false,
        "primaryKey": true,
        "required": true,
        "system": true,
        "type": "text"
      },
      {
        "autogeneratePattern": "",
        "help": "",
        "hidden": false,
        "id": "_clone_O32U",
        "max": 120,
        "min": 0,
        "name": "station",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
      },
      {
        "help": "",
        "hidden": false,
        "id": "_clone_xZhf",
        "max": 55,
        "min": 50,
        "name": "lat",
        "onlyInt": false,
        "presentable": false,
        "required": true,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "_clone_oyWS",
        "max": 33,
        "min": 26,
        "name": "lon",
        "onlyInt": false,
        "presentable": false,
        "required": true,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "_clone_Q5t9",
        "max": null,
        "min": 0,
        "name": "dose_rate",
        "onlyInt": false,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "_clone_Pdz9",
        "max": "",
        "min": "",
        "name": "observed_at",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "date"
      },
      {
        "cascadeDelete": false,
        "collectionId": "pbc_1124997656",
        "help": "",
        "hidden": false,
        "id": "_clone_78JG",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "source",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      }
    ],
    "id": "pbc_1753211449",
    "indexes": [],
    "listRule": "",
    "name": "radiation_latest",
    "system": false,
    "type": "view",
    "updateRule": null,
    "viewQuery": "SELECT r.id, r.station, r.lat, r.lon, r.dose_rate, r.observed_at, r.source FROM radiation_readings r WHERE r.observed_at = (SELECT MAX(h.observed_at) FROM radiation_readings h WHERE h.station = r.station)",
    "viewRule": ""
  });

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_1753211449");

  return app.delete(collection);
})
