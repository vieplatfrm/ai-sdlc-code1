Feature: One product over the JSON API

  @REQ-07 @REQ-16
  Scenario: The shopper opens one product
    Given the product "Blue mug" has a price, a description, an image and the categories "Kitchen" and "Gifts"
    When the shopper opens the product "Blue mug"
    Then the shopper sees the name, the price, the description and the image of "Blue mug"
    And the shopper sees the categories "Kitchen" and "Gifts"

  @REQ-09
  Scenario: The shopper opens a product that does not exist
    Given the catalog has no product with the ID "999"
    When the shopper opens the product with the ID "999"
    Then the response status is 404
    And the shopper sees the message "Product not found"
