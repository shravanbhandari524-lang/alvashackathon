export const getProduct = async (req, res) => {
  try {
    const id = req.params.id;
    return res.json("id reached");
  } catch (err) {
    console.log("error");
    return res.json(err.message);
  }
};
export const create = async (req, res) => {
  try {
    const id = req.params.id;
    return res.json("id reached");
  } catch (err) {
    console.log("error");
    return res.json(err.message);
  }
};

export const update = async (req, res) => {
  try {
    const id = req.params.id;
    return res.json("id reached");
  } catch (err) {
    console.log("error");
    return res.json(err.message);
  }
};

export const delet = async (req, res) => {
  try {
    const id = req.params.id;
    return res.json("id reached");
  } catch (err) {
    console.log("error");
    return res.json(err.message);
  }
};
