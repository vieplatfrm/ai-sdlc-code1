Feature: Product list over the JSON API

  @REQ-01 @REQ-04
  Scenario Outline: The product list is in pages of 20 products
    Given the catalog has <total> products
    When the shopper opens page <page> of the product list
    Then the response status is 200
    And the shopper sees <shown> products
    And the shopper sees page <page> of <pages>

    Examples:
      | total | page | shown | pages |
      | 5     | 1    | 5     | 1     |
      | 20    | 1    | 20    | 1     |
      | 45    | 1    | 20    | 3     |
      | 45    | 3    | 5     | 3     |

  @REQ-02 @REQ-16
  Scenario: Each product in the list shows its name, price and image
    Given the catalog has the product "Blue mug" with the price 9.5 EUR and an image
    When the shopper opens the product list
    Then the shopper sees "Blue mug", "9.50 EUR" and the image of "Blue mug"

  @REQ-04
  Scenario: The shopper goes to the next page
    Given the catalog has 45 products
    And the shopper sees page 1 of the product list
    When the shopper goes to the next page
    Then the shopper sees products 21 to 40 in the sort order

  @REQ-05
  Scenario: The shopper asks for a page that does not exist
    Given the catalog has 45 products
    When the shopper opens page 9 of the product list
    Then the response status is 404
    And the shopper sees the message "Page not found"

  @REQ-06
  Scenario: The catalog is empty
    Given the catalog has 0 products
    When the shopper opens the product list
    Then the response status is 200
    And the shopper sees the message "No products yet"
