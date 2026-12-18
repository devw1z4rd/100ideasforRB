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
        "id": "select3839566106",
        "maxSelect": 1,
        "name": "layer",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "wind",
          "protected",
          "cesium"
        ]
      },
      {
        "help": "",
        "hidden": false,
        "id": "json1110206997",
        "maxSize": 3000000,
        "name": "payload",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "json"
      },
      {
        "autogeneratePattern": "",
        "help": "",
        "hidden": false,
        "id": "text3317178062",
        "max": 50,
        "min": 0,
        "name": "period",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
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
    "id": "pbc_1555826428",
    "indexes": [
      "CREATE UNIQUE INDEX idx_map_layer ON map_layers (layer)"
    ],
    "listRule": "",
    "name": "map_layers",
    "system": false,
    "type": "base",
    "updateRule": null,
    "viewRule": ""
  });

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_1555826428");

  return app.delete(collection);
})
