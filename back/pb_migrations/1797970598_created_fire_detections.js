/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = new Collection({
    "createRule": null,
    "deleteRule": null,
    "fields": [
      {
        "autogeneratePattern": "[a-z0-9]{15}",
        "help": "",
        "hidden": false,
        "id": "text3208210256",
        "max": 15,
        "min": 15,
        "name": "id",
        "pattern": "^[a-z0-9]+$",
        "presentable": false,
        "primaryKey": true,
        "required": true,
        "system": true,
        "type": "text"
      },
      {
        "help": "",
        "hidden": false,
        "id": "date602433385",
        "max": "",
        "min": "",
        "name": "observed_at",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "date"
      },
      {
        "help": "",
        "hidden": false,
        "id": "select1875323447",
        "maxSelect": 1,
        "name": "satellite",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "N20",
          "N21"
        ]
      },
      {
        "help": "",
        "hidden": false,
        "id": "number2499937429",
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
        "id": "number4142125153",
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
        "cascadeDelete": false,
        "collectionId": "pbc_214498884",
        "help": "",
        "hidden": false,
        "id": "relation834753671",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "district",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "help": "",
        "hidden": false,
        "id": "select158830993",
        "maxSelect": 1,
        "name": "confidence",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "low",
          "nominal",
          "high"
        ]
      },
      {
        "help": "",
        "hidden": false,
        "id": "number4262921416",
        "max": null,
        "min": 0,
        "name": "frp",
        "onlyInt": false,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "bool3403110706",
        "name": "has_frp",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "bool"
      },
      {
        "cascadeDelete": false,
        "collectionId": "pbc_1124997656",
        "help": "",
        "hidden": false,
        "id": "relation1602912115",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "source",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      }
    ],
    "id": "pbc_4031119665",
    "indexes": [
      "CREATE UNIQUE INDEX idx_fire_detection ON fire_detections (observed_at,satellite,lat,lon)",
      "CREATE INDEX idx_fire_district ON fire_detections (district,observed_at)"
    ],
    "listRule": null,
    "name": "fire_detections",
    "system": false,
    "type": "base",
    "updateRule": null,
    "viewRule": null
  });

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_4031119665");

  return app.delete(collection);
})
