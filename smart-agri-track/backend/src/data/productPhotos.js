/**
 * Photographs bundled with the sample catalogue.
 *
 * Every file in backend/assets/products was downloaded from Wikimedia Commons and is
 * used under the licence recorded below. Attribution is required for the CC BY and
 * CC BY-SA images, so it is exposed on the API and shown under each product photo.
 * 'subject' describes what the photograph actually shows; several listings use a
 * representative photo of the same kind of input or equipment rather than the exact
 * retail pack, and the caption says so.
 */
const PRODUCT_PHOTOS = {
  "prd-maize-seed": {
    file: "prd-maize-seed.jpg",
    subject: "Maize kernels",
    license: "CC BY-SA 3.0",
    artist: "Rasbak",
    source: "https://commons.wikimedia.org/wiki/File:Zea_mays_seeds_closeup.jpg",
  },
  "prd-paddy-seed": {
    file: "prd-paddy-seed.jpg",
    subject: "Paddy seed",
    license: "CC BY-SA 3.0",
    artist: "Vijayakumarblathur",
    source: "https://commons.wikimedia.org/wiki/File:Ponni_paddy_seed.JPG",
  },
  "prd-tomato-seed": {
    file: "prd-tomato-seed.jpg",
    subject: "Tomato plant with fruit",
    license: "CC BY 4.0",
    artist: "George Chernilevsky",
    source: "https://commons.wikimedia.org/wiki/File:Tomato_plant_2026_G3.jpg",
  },
  "prd-urea": {
    file: "prd-urea.jpg",
    subject: "Fertiliser sack",
    license: "CC BY 4.0",
    artist: "Vee Satayamas",
    source: "https://commons.wikimedia.org/wiki/File:A_bag_of_Astv_fertilizer.jpg",
  },
  "prd-dap": {
    file: "prd-dap.jpg",
    subject: "DAP granules",
    license: "CC BY-SA 4.0",
    artist: "Suyash Dwivedi",
    source: "https://commons.wikimedia.org/wiki/File:DAP_(Diammonium_Phosphate)_Granules_(1).jpg",
  },
  "prd-mop": {
    file: "prd-mop.jpg",
    subject: "Potash granules",
    license: "CC BY-SA 4.0",
    artist: "Abbas cucaniensis",
    source: "https://commons.wikimedia.org/wiki/File:Compacted_potassium_chloride,_fertilizer_grade.jpg",
  },
  "prd-vermicompost": {
    file: "prd-vermicompost.jpg",
    subject: "Vermicompost in a bucket",
    license: "CC BY 4.0",
    artist: "Matthew.kowal",
    source: "https://commons.wikimedia.org/wiki/File:Maintaining_a_5_gallon_vermicompost_bucket_that_is_buried_in_a_plot_at_the_Garfield_Neighborhood_Garden_in_Phoenix,_Arizona.jpg",
  },
  "prd-neem-cake": {
    file: "prd-neem-cake.jpg",
    subject: "Neem fruit and seed",
    license: "CC BY-SA 4.0",
    artist: "Paryavarana Margadarsi Vaisakhi",
    source: "https://commons.wikimedia.org/wiki/File:Collected_fruits_and_seeds_of_(Azadirachta_indica)_Neem_tree_in_Visakhapatnam.jpg",
  },
  "prd-neem-oil": {
    file: "prd-neem-oil.jpg",
    subject: "Neem oil bottle",
    license: "CC BY-SA 4.0",
    artist: "Marcolasc81",
    source: "https://commons.wikimedia.org/wiki/File:Neem%C3%B6l_als_nat%C3%BCrliches_Pflanzenschutzmittel.jpg",
  },
  "prd-mancozeb": {
    file: "prd-mancozeb.jpg",
    subject: "Farmer spraying a paddy field",
    license: "CC BY-SA 4.0",
    artist: "T. R. Shankar Raman",
    source: "https://commons.wikimedia.org/wiki/File:Sulawesi_farmer_rice_agrochemical_1.jpg",
  },
  "prd-pheromone": {
    file: "prd-pheromone.jpg",
    subject: "Pheromone trap",
    license: "CC0",
    artist: "Bj.schoenmakers",
    source: "https://commons.wikimedia.org/wiki/File:Pheromone_trap,_Mookerheide,_the_Netherlands.JPG",
  },
  "prd-drip-kit": {
    file: "prd-drip-kit.jpg",
    subject: "Drip irrigation line",
    license: "CC BY-SA 4.0",
    artist: "\u054e\u0578\u056c\u0578\u0564\u0575\u0561 \u054d\u057f\u0565\u0583\u0561\u0576\u0575\u0561\u0576",
    source: "https://commons.wikimedia.org/wiki/File:Drip_irrigation_(Armenia).jpg",
  },
  "prd-sprinkler": {
    file: "prd-sprinkler.jpg",
    subject: "Sprinkler head in a field",
    license: "CC BY-SA 4.0",
    artist: "User: Vraj Acharya, WELL Labs",
    source: "https://commons.wikimedia.org/wiki/File:Sprinkler_head_in_a_cultivated_field_in_Raichur.jpg",
  },
  "prd-pump": {
    file: "prd-pump.jpg",
    subject: "Submersible pump",
    license: "CC BY-SA 3.0",
    artist: "Thamizhpparithi Maari",
    source: "https://commons.wikimedia.org/wiki/File:A_photo_on_Submersible_Pump.JPG",
  },
  "prd-khurpi": {
    file: "prd-khurpi.jpg",
    subject: "Hand tools",
    license: "CC BY-SA 4.0",
    artist: "Chirifo",
    source: "https://commons.wikimedia.org/wiki/File:A_Hoe.jpg",
  },
  "prd-spade": {
    file: "prd-spade.jpg",
    subject: "Spade and garden fork",
    license: "CC BY-SA 4.0",
    artist: "Kolforn (Kolforn) I'd appreciate if you could mail me (Kolforn@gmail.com) if you want to use this picture out of the Wikimedia project scope. This file is licensed under the Creative Commons Attribution-Share Alike 4.0 International license. You are free: to share \u2013 to copy, distribute and transmit the work to remix \u2013 to adapt the work Under the following conditions: attribution \u2013 You must give appropriate credit, provide a link to the license, and indicate if changes were made. You may do so in any reasonable manner, but not in any way that suggests the licensor endorses you or your use. share alike \u2013 If you remix, transform, or build upon the material, you must distribute your contributions under the same or compatible license as the original.https://creativecommons.org/licenses/by-sa/4.0CC BY-SA 4.0 Creative Commons Attribution-Share Alike 4.0 truetrue",
    source: "https://commons.wikimedia.org/wiki/File:-2023-01-23_Garden_Spade_and_Fork,_Trimingham,_Norfolk.JPG",
  },
  "prd-sprayer": {
    file: "prd-sprayer.jpg",
    subject: "Knapsack sprayer",
    license: "CC BY-SA 4.0",
    artist: "Safapalanadan94",
    source: "https://commons.wikimedia.org/wiki/File:Knapsack_sprayer.jpg",
  },
  "prd-power-weeder": {
    file: "prd-power-weeder.jpg",
    subject: "Rotary tiller",
    license: "CC BY-SA 3.0",
    artist: "pauk",
    source: "https://commons.wikimedia.org/wiki/File:MotoRotaryTillerKrot.jpg",
  },
  "prd-soil-kit": {
    file: "prd-soil-kit.jpg",
    subject: "Soil testing apparatus",
    license: "CC BY-SA 3.0",
    artist: "Irvin calicut",
    source: "https://commons.wikimedia.org/wiki/File:Apparatus.jpg",
  },
  "prd-ph-meter": {
    file: "prd-ph-meter.jpg",
    subject: "Digital pH meter",
    license: "CC BY 4.0",
    artist: "Pakideadithya",
    source: "https://commons.wikimedia.org/wiki/File:Digital_pH_meter_.jpg",
  },
  "prd-biofert": {
    file: "prd-biofert.jpg",
    subject: "Liquid organic fertiliser bottles",
    license: "CC BY 3.0",
    artist: "Alamgetoe",
    source: "https://commons.wikimedia.org/wiki/File:GETOE_is_Liquid_Organics_Fertillizer.jpg",
  },
  "prd-mulch": {
    file: "prd-mulch.jpg",
    subject: "Black plastic mulch in a field",
    license: "CC BY-SA 4.0",
    artist: "Hayan Alhasan",
    source: "https://commons.wikimedia.org/wiki/File:Strawberry_field_using_black_mulch_in_Umm_Haratayn_al-Gharbiyah,_Homs.jpg",
  },
};

module.exports = { PRODUCT_PHOTOS };
